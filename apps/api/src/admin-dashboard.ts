import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { NotFoundException, BadRequestException } from "@nestjs/common";
import { z } from "zod";
import { pool, tx, one, rows } from "./db";
import { faceComparisonEnabled } from "./photo-verification";
export async function overview() {
  const [users, activity, queue, trend] = await Promise.all([
    one(
      pool,
      "SELECT count(*)::int AS total,count(*) FILTER(WHERE NOT demo)::int AS real,count(*) FILTER(WHERE demo)::int AS demo,count(*) FILTER(WHERE suspended)::int AS suspended,count(*) FILTER(WHERE NOT demo AND email_verified_at IS NOT NULL)::int AS email_verified,count(*) FILTER(WHERE NOT demo AND onboarded_at IS NOT NULL)::int AS onboarded FROM users",
    ),
    one(
      pool,
      "SELECT (SELECT count(*)::int FROM connections WHERE state='matched') AS matches,(SELECT count(*)::int FROM posts) AS moments,(SELECT count(*)::int FROM messages WHERE unsent_at IS NULL) AS messages,(SELECT count(*)::int FROM posts WHERE created_at>now()-interval '7 days') AS weekly_moments,(SELECT count(*)::int FROM reports WHERE state='open') AS open_reports,(SELECT count(*)::int FROM area_presence WHERE expires_at>now()) AS sharing_area,(SELECT count(DISTINCT user_id)::int FROM sessions WHERE expires_at>now()) AS signed_in",
    ),
    one(
      pool,
      "SELECT count(*) FILTER(WHERE state='pending')::int AS pending,count(*) FILTER(WHERE state='approved')::int AS approved,count(*) FILTER(WHERE state='rejected')::int AS rejected FROM selfie_reviews",
    ),
    rows(
      pool,
      "SELECT to_char(d,'Mon DD') AS day,(SELECT count(*)::int FROM users u WHERE u.created_at>=d AND u.created_at<d+interval '1 day') AS users,(SELECT count(*)::int FROM posts p WHERE p.created_at>=d AND p.created_at<d+interval '1 day') AS moments FROM generate_series(date_trunc('day',now())-interval '6 days',date_trunc('day',now()),interval '1 day') d",
    ),
  ]);
  return {
    users,
    activity,
    verification: queue,
    trend,
    faceComparisonEnabled: faceComparisonEnabled(),
    generatedAt: new Date().toISOString(),
  };
}
export async function users(query: string) {
  return rows(
    pool,
    "SELECT u.id,u.name,u.city,u.demo,u.suspended,u.paused,u.email_verified_at IS NOT NULL AS email_verified,u.onboarded_at IS NOT NULL AS onboarded,u.created_at,EXISTS(SELECT 1 FROM selfie_reviews v WHERE v.owner=u.id AND v.post_id IS NULL AND v.profile_media_id=u.avatar_id AND v.state='approved') AS selfie_verified FROM users u WHERE u.name ILIKE $1 OR u.id::text=$2 ORDER BY u.created_at DESC LIMIT 100",
    ["%" + query.slice(0, 80) + "%", query],
  );
}
export async function setSuspension(id: string, raw: unknown) {
  const d = z
    .object({
      suspended: z.boolean(),
      reason: z.string().trim().min(5).max(500),
    })
    .parse(raw);
  return tx(async (db) => {
    if (!(await one(db, "SELECT 1 FROM users WHERE id=$1", [id])))
      throw new NotFoundException();
    await db.query("UPDATE users SET suspended=$2 WHERE id=$1", [
      id,
      d.suspended,
    ]);
    if (d.suspended)
      await db.query("DELETE FROM sessions WHERE user_id=$1", [id]);
    await db.query("INSERT INTO audit(id,action,target) VALUES($1,$2,$3)", [
      randomUUID(),
      (d.suspended ? "suspend: " : "restore: ") + d.reason,
      id,
    ]);
    return { ok: true };
  });
}
export async function reviewQueue() {
  return rows(
    pool,
    "SELECT v.id,v.owner,v.post_id,v.state,v.reason,v.method,v.created_at,v.retention_until,v.selfie_path IS NOT NULL AND v.retention_until>now() AS evidence_available,cardinality(v.reference_paths) AS photo_count,u.name,u.demo FROM selfie_reviews v JOIN users u ON u.id=v.owner ORDER BY (v.state='pending') DESC,v.created_at DESC LIMIT 100",
  );
}
export async function evidence(id: string, index: string) {
  const r = await one(
    pool,
    "SELECT selfie_path,reference_paths FROM selfie_reviews WHERE id=$1 AND retention_until>now()",
    [id],
  );
  const n = index === "selfie" ? -1 : Number(index);
  if (!r || !Number.isInteger(n) || n < -1 || n >= r.reference_paths.length)
    throw new NotFoundException();
  const path = n === -1 ? r.selfie_path : r.reference_paths[n];
  if (!path) throw new NotFoundException();
  await pool.query(
    "INSERT INTO audit(id,action,target) VALUES($1,'verification_evidence_viewed',$2)",
    [randomUUID(), id],
  );
  return readFile(path).catch(() => {
    throw new NotFoundException();
  });
}
export async function review(id: string, raw: unknown) {
  const d = z
    .object({
      state: z.enum(["approved", "rejected"]),
      reason: z.string().trim().min(5).max(500),
      comparedAll: z.boolean().default(false),
    })
    .parse(raw);
  return tx(async (db) => {
    const r = await one(
      db,
      "SELECT * FROM selfie_reviews WHERE id=$1 AND retention_until>now() FOR UPDATE",
      [id],
    );
    if (!r || r.state === "withdrawn" || !r.selfie_path)
      throw new NotFoundException("Review evidence unavailable.");
    if (d.state === "approved" && !d.comparedAll)
      throw new BadRequestException(
        "Confirm reviewing the selfie against every reference photo.",
      );
    await db.query(
      "UPDATE selfie_reviews SET state=$2,reason=$3,reviewed_at=now(),method='manual' WHERE id=$1",
      [id, d.state, d.reason],
    );
    await db.query("INSERT INTO audit(id,action,target) VALUES($1,$2,$3)", [
      randomUUID(),
      "selfie_" + d.state,
      id,
    ]);
    return { ok: true };
  });
}
