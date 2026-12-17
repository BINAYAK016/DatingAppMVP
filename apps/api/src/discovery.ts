import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import {
  DB,
  matched,
  one,
  profile,
  publicFields,
  rows,
  tx,
  pairTx,
  readTx,
} from "./db";
import { uuid } from "./validation";
import { demoProfilePreviewSql } from "./demo-mode";
import { consumeAllowance, paidAccessSql } from "./plan-access";

// Both people's explicit preferences apply. Incoming Likes never affect ordering
// or the profile projection, so discovery cannot act as an incoming-Likes inbox.
export const eligibility = `NOT u.paused AND NOT u.suspended AND NOT me.paused AND NOT me.suspended
 AND u.demo=me.demo
 AND (u.demo OR (u.email_verified_at IS NOT NULL AND u.onboarded_at IS NOT NULL))
 AND (me.demo OR (me.email_verified_at IS NOT NULL AND me.onboarded_at IS NOT NULL))
 AND (COALESCE(me.preferences->'intents','[]'::jsonb)='[]'::jsonb OR me.preferences->'intents' ? u.intent)
 AND (COALESCE(u.preferences->'intents','[]'::jsonb)='[]'::jsonb OR u.preferences->'intents' ? me.intent)
 AND EXTRACT(YEAR FROM age(u.birth_date)) BETWEEN (me.preferences->>'minAge')::int AND (me.preferences->>'maxAge')::int
 AND EXTRACT(YEAR FROM age(me.birth_date)) BETWEEN (u.preferences->>'minAge')::int AND (u.preferences->>'maxAge')::int
 AND (me.preferences->'cities'='[]'::jsonb OR me.preferences->'cities' ? u.city)
 AND (u.preferences->'cities'='[]'::jsonb OR u.preferences->'cities' ? me.city)
 AND (me.preferences->'genders'='[]'::jsonb OR me.preferences->'genders' ? u.gender)
 AND (u.preferences->'genders'='[]'::jsonb OR u.preferences->'genders' ? me.gender)
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.actor=me.id AND b.target=u.id) OR (b.actor=u.id AND b.target=me.id))
 AND NOT EXISTS(SELECT 1 FROM connections c WHERE c.a=LEAST(me.id,u.id) AND c.b=GREATEST(me.id,u.id) AND c.state IN ('matched','declined','ended'))
 AND (NOT EXISTS(SELECT 1 FROM billing_preferences bp WHERE bp.user_id=me.id AND bp.incognito) OR ${paidAccessSql("me.id")})
 AND (NOT EXISTS(SELECT 1 FROM billing_preferences bp WHERE bp.user_id=u.id AND bp.incognito) OR
   (${paidAccessSql("u.id")} AND EXISTS(SELECT 1 FROM discovery_actions d WHERE d.actor=u.id AND d.target=me.id AND d.kind IN ('like','super') AND d.undone_at IS NULL)))
 AND (NOT ${paidAccessSql("me.id")} OR NOT EXISTS(SELECT 1 FROM jsonb_each_text(COALESCE((SELECT lifestyle FROM billing_preferences WHERE user_id=me.id),'{}'::jsonb)) f WHERE u.lifestyle->>f.key IS DISTINCT FROM f.value))
 AND (NOT ${paidAccessSql("u.id")} OR NOT EXISTS(SELECT 1 FROM jsonb_each_text(COALESCE((SELECT lifestyle FROM billing_preferences WHERE user_id=u.id),'{}'::jsonb)) f WHERE me.lifestyle->>f.key IS DISTINCT FROM f.value))`;
const discoveryCursor = z
  .object({ at: z.iso.datetime({ offset: true }), id: uuid })
  .strict();
export async function candidatesPage(
  db: DB,
  actor: string,
  cursor?: string,
  limit = 8,
) {
  z.number().int().min(1).max(10).parse(limit);
  let after: z.infer<typeof discoveryCursor> | undefined;
  if (cursor !== undefined) {
    if (cursor.length > 240)
      throw new BadRequestException("Invalid discovery cursor.");
    try {
      after = discoveryCursor.parse(
        JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
      );
    } catch {
      throw new BadRequestException("Invalid discovery cursor.");
    }
  }
  const found = await rows(
    db,
    `SELECT ${publicFields},
    COALESCE((SELECT json_agg(json_build_object('id',pm.media_id,'kind',m.kind,'position',pm.position) ORDER BY pm.position, pm.media_id)
      FROM profile_media pm JOIN media m ON m.id=pm.media_id WHERE pm.user_id=users.id AND NOT users.demo),'[]'::json) AS media,
    to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at FROM users WHERE id IN (
    SELECT u.id FROM users u CROSS JOIN users me WHERE me.id=$1 AND u.id<>me.id AND ${eligibility}
    AND NOT EXISTS(SELECT 1 FROM discovery_actions d WHERE d.actor=me.id AND d.target=u.id AND d.undone_at IS NULL)
  ) AND ($2::timestamptz IS NULL OR (created_at,id)>($2::timestamptz,$3::uuid)) ORDER BY created_at,id LIMIT $4`,
    [actor, after?.at ?? null, after?.id ?? null, limit + 1],
  );
  const page = found.slice(0, limit),
    last = page.at(-1);
  return {
    items: page.map(({ cursor_at, ...person }) => person),
    nextCursor:
      found.length > limit && last
        ? Buffer.from(
            JSON.stringify({ at: last.cursor_at, id: last.id }),
          ).toString("base64url")
        : null,
  };
}
export async function candidates(db: DB, actor: string) {
  return (await candidatesPage(db, actor)).items;
}
export async function lastUndo(db: DB, actor: string) {
  const action = await one(
    db,
    "SELECT id,target,kind FROM discovery_actions WHERE actor=$1 AND undone_at IS NULL ORDER BY ordinal DESC LIMIT 1",
    [actor],
  );
  if (!action) return null;
  if (
    process.env.BILLING_ENABLED === "true" &&
    action.kind !== "pass" &&
    !(await one(db, "SELECT demo FROM users WHERE id=$1", [actor]))?.demo
  )
    return null;
  const closed = await one(
    db,
    "SELECT 1 FROM connections WHERE a=LEAST($1::uuid,$2::uuid) AND b=GREATEST($1::uuid,$2::uuid) AND state<>'pending'",
    [actor, action.target],
  );
  return closed ? null : action.id;
}
export async function swipe(actor: string, target: string, body: unknown) {
  return pairTx(actor, target, (db) => swipeInTx(db, actor, target, body));
}
// Seed/reset uses this same authoritative transition inside its atomic transaction.
export async function swipeInTx(
  db: DB,
  actor: string,
  target: string,
  body: unknown,
) {
  const input = z
    .object({ action: z.enum(["like", "pass", "super"]), clientId: uuid })
    .parse(body);
  const prior = await one(db, "SELECT * FROM discovery_actions WHERE id=$1", [
    input.clientId,
  ]);
  if (prior) {
    if (
      prior.actor !== actor ||
      prior.target !== target ||
      prior.kind !== input.action ||
      prior.undone_at
    )
      throw new ConflictException(
        "This action has already changed. Refresh discovery.",
      );
    return { id: prior.id, matched: await matched(db, actor, target) };
  }
  const valid = await one(
    db,
    `SELECT 1 FROM users u CROSS JOIN users me WHERE u.id=$2 AND me.id=$1 AND u.id<>me.id AND ${eligibility}`,
    [actor, target],
  );
  if (!valid)
    throw new NotFoundException(
      "Profile unavailable for your current preferences.",
    );
  if (
    await one(
      db,
      "SELECT 1 FROM discovery_actions WHERE actor=$1 AND target=$2 AND undone_at IS NULL",
      [actor, target],
    )
  )
    throw new ConflictException("You have already decided on this profile.");
  if (input.action !== "pass") await consumeAllowance(db, actor, "likes");
  await db.query(
    "INSERT INTO discovery_actions(id,actor,target,kind) VALUES($1,$2,$3,$4)",
    [input.clientId, actor, target, input.action],
  );
  const mutual =
    input.action !== "pass" &&
    !!(await one(
      db,
      "SELECT 1 FROM discovery_actions WHERE actor=$2 AND target=$1 AND kind IN ('like','super') AND undone_at IS NULL",
      [actor, target],
    ));
  if (mutual) {
    await db.query(
      `INSERT INTO connections(a,b,sender,state) VALUES(LEAST($1::uuid,$2::uuid),GREATEST($1::uuid,$2::uuid),$1,'matched')
        ON CONFLICT(a,b) DO UPDATE SET state='matched',note='' WHERE connections.state='pending'`,
      [actor, target],
    );
    for (const [recipient, sender] of [
      [actor, target],
      [target, actor],
    ]) {
      await db.query(
        "INSERT INTO notifications(id,recipient,actor,kind,body) VALUES($1,$2,$3,'match','You have a new mutual match.')",
        [randomUUID(), recipient, sender],
      );
    }
  }
  return { id: input.clientId, matched: mutual };
}
export async function undo(actor: string, id: string) {
  return tx(async (db) => {
    if ((await lastUndo(db, actor)) !== id)
      throw new BadRequestException(
        "Only your latest decision before a mutual match can be undone.",
      );
    const action = await one(
      db,
      "SELECT target,undone_at FROM discovery_actions WHERE id=$1 AND actor=$2 FOR UPDATE",
      [id, actor],
    );
    if (!action || action.undone_at)
      throw new ConflictException("That decision has already changed.");
    if (
      await one(
        db,
        "SELECT 1 FROM blocks WHERE (actor=$1 AND target=$2) OR (actor=$2 AND target=$1)",
        [actor, action.target],
      )
    )
      throw new NotFoundException("Profile unavailable.");
    await consumeAllowance(db, actor, "undos");
    await db.query("UPDATE discovery_actions SET undone_at=now() WHERE id=$1", [
      id,
    ]);
    await db.query(
      "DELETE FROM connections WHERE sender=$1 AND (a=$2 OR b=$2) AND state='pending'",
      [actor, action.target],
    );
    return { ok: true };
  });
}
export async function visibleProfile(actor: string, target: string) {
  return readTx(async (db) => {
    const visible =
      actor === target ||
      (await matched(db, actor, target)) ||
      (await one(
        db,
        `SELECT 1 FROM users u CROSS JOIN users me WHERE me.id=$1 AND u.id=$2 AND (${eligibility} OR ${demoProfilePreviewSql()})`,
        [actor, target],
      ));
    if (!visible) throw new NotFoundException("Profile unavailable.");
    return {
      ...(await profile(db, target)),
      media: await rows(
        db,
        "SELECT p.media_id AS id,m.kind,p.position FROM profile_media p JOIN media m ON m.id=p.media_id WHERE p.user_id=$1 ORDER BY p.position,p.media_id",
        [target],
      ),
    };
  });
}
