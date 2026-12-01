import {
  ForbiddenException,
  HttpException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { DB, one, pool, rows } from "./db";
import type { PoolClient } from "pg";
import { limits, Plan } from "./billing-catalog";
import { z } from "zod";
import { profileInput, uuid } from "./validation";

let billingInFlight = 0;
// External payment calls never hold the social-mutation global lock. Admission
// also reserves most of the shared pool for chat, discovery and safety requests.
export async function billingTx<T>(
  fn: (db: PoolClient) => Promise<T>,
): Promise<T> {
  if (billingInFlight >= 2)
    throw new ServiceUnavailableException(
      "Billing is busy. Please try again shortly.",
    );
  billingInFlight++;
  let db: PoolClient | undefined;
  try {
    db = await pool.connect();
    await db.query("BEGIN");
    const result = await fn(db);
    await db.query("COMMIT");
    return result;
  } catch (e) {
    if (db) await db.query("ROLLBACK");
    throw e;
  } finally {
    db?.release();
    billingInFlight--;
  }
}

export const paidAccessSql = (id: string) =>
  `EXISTS(SELECT 1 FROM billing_subscriptions bs JOIN billing_customers bc ON bc.user_id=bs.user_id WHERE bs.user_id=${id} AND bc.mode='${process.env.BILLING_MODE === "live" ? "live" : "test"}' AND bs.status IN ('active','past_due') AND bs.paid_until>now())`;
export async function effectivePlan(db: DB, actor: string): Promise<Plan> {
  const row = await one(
    db,
    `SELECT plan FROM billing_subscriptions WHERE user_id=$1 AND ${paidAccessSql("$1")} AND status IN ('active','past_due') AND paid_until>now()`,
    [actor],
  );
  return row?.plan === "premium"
    ? "premium"
    : row?.plan === "plus"
      ? "plus"
      : "free";
}
export async function billingLock(db: DB, actor: string) {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,8675309))", [
    actor,
  ]);
}
export async function consumeAllowance(
  db: DB,
  actor: string,
  kind: "likes" | "undos",
) {
  if (
    process.env.BILLING_ENABLED !== "true" ||
    (await one(db, "SELECT demo FROM users WHERE id=$1", [actor]))?.demo
  )
    return;
  const plan = await effectivePlan(db, actor),
    cap = limits[plan][kind];
  if (cap === null) return;
  const result = await one(
    db,
    `INSERT INTO billing_usage(user_id,day,${kind}) VALUES($1,(now() AT TIME ZONE 'UTC')::date,1)
    ON CONFLICT(user_id,day) DO UPDATE SET ${kind}=billing_usage.${kind}+1 WHERE billing_usage.${kind}<$2 RETURNING ${kind}`,
    [actor, cap],
  );
  if (!result)
    throw new HttpException(
      `Your ${kind === "likes" ? "Like" : "Undo"} allowance is used for today. It resets at midnight UTC. You can continue chatting and playing with your matches.`,
      429,
    );
}
export const lifestyleFilters = z
  .object({
    smoking: z.string().trim().min(1).max(40).optional(),
    drinking: z.string().trim().min(1).max(40).optional(),
    pets: z.string().trim().min(1).max(40).optional(),
    fitness: z.string().trim().min(1).max(40).optional(),
  })
  .strict();
export async function planPreferences(actor: string) {
  const preferences = await one(
    pool,
    "SELECT incognito,lifestyle FROM billing_preferences WHERE user_id=$1",
    [actor],
  );
  const plan = await effectivePlan(pool, actor);
  return {
    plan,
    limits: limits[plan],
    incognito: preferences?.incognito || false,
    lifestyle: preferences?.lifestyle || {},
    saved: await rows(
      pool,
      "SELECT id,name,preferences,lifestyle FROM saved_discovery_filters WHERE user_id=$1 ORDER BY created_at,id",
      [actor],
    ),
  };
}
export async function updatePlanPreferences(actor: string, body: unknown) {
  const input = z
    .object({ incognito: z.boolean(), lifestyle: lifestyleFilters })
    .strict()
    .parse(body);
  return billingTx(async (db) => {
    await billingLock(db, actor);
    if (
      (input.incognito || Object.keys(input.lifestyle).length) &&
      (await effectivePlan(db, actor)) === "free"
    )
      throw new ForbiddenException(
        "Plus or Premium is required for Incognito and additional lifestyle filters. You can always turn them off.",
      );
    await db.query(
      "INSERT INTO billing_preferences(user_id,incognito,lifestyle) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET incognito=EXCLUDED.incognito,lifestyle=EXCLUDED.lifestyle",
      [actor, input.incognito, JSON.stringify(input.lifestyle)],
    );
    return { ok: true };
  });
}
export async function saveFilters(actor: string, body: unknown) {
  const input = z
    .object({ id: uuid, name: z.string().trim().min(1).max(60) })
    .strict()
    .parse(body);
  return billingTx(async (db) => {
    await billingLock(db, actor);
    const cap = limits[await effectivePlan(db, actor)].savedFilters;
    const collision = await one(
      db,
      "SELECT user_id FROM saved_discovery_filters WHERE id=$1",
      [input.id],
    );
    if (collision && collision.user_id !== actor)
      throw new ForbiddenException(
        "That saved filter combination is unavailable.",
      );
    const own = await one(
      db,
      "SELECT id FROM saved_discovery_filters WHERE id=$1 AND user_id=$2",
      [input.id, actor],
    );
    const count = await one(
      db,
      "SELECT count(*)::int AS n FROM saved_discovery_filters WHERE user_id=$1",
      [actor],
    );
    if (cap !== null && (!cap || (!own && count.n >= cap)))
      throw new ForbiddenException(
        cap
          ? "Plus includes three saved filter combinations. Premium has no plan quota."
          : "Saved filter combinations are included with Plus and Premium.",
      );
    await db.query(
      `INSERT INTO saved_discovery_filters(id,user_id,name,preferences,lifestyle)
      SELECT $1,id,$3,preferences,COALESCE((SELECT lifestyle FROM billing_preferences WHERE user_id=$2),'{}'::jsonb) FROM users WHERE id=$2
      ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,preferences=EXCLUDED.preferences,lifestyle=EXCLUDED.lifestyle WHERE saved_discovery_filters.user_id=$2`,
      [input.id, actor, input.name],
    );
    return { ok: true };
  });
}
export async function applyFilters(actor: string, id: string) {
  return billingTx(async (db) => {
    await billingLock(db, actor);
    if ((await effectivePlan(db, actor)) === "free")
      throw new ForbiddenException(
        "Plus or Premium is required to use saved filters.",
      );
    const saved = await one(
      db,
      "SELECT * FROM saved_discovery_filters WHERE id=$1 AND user_id=$2",
      [id, actor],
    );
    if (!saved) throw new ForbiddenException("Saved filters unavailable.");
    const preferences = profileInput.shape.preferences.parse(saved.preferences);
    const lifestyle = lifestyleFilters.parse(saved.lifestyle);
    await db.query("UPDATE users SET preferences=$2 WHERE id=$1", [
      actor,
      JSON.stringify(preferences),
    ]);
    await db.query(
      "INSERT INTO billing_preferences(user_id,lifestyle) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET lifestyle=EXCLUDED.lifestyle",
      [actor, JSON.stringify(lifestyle)],
    );
    return { ok: true };
  });
}
