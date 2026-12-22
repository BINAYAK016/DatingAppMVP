import { Pool, PoolClient } from "pg";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { ForbiddenException } from "@nestjs/common";

export type DB = Pool | PoolClient;
export const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    "postgres://sangai:local-beta-only@localhost:15432/sangai",
  max: 10,
});
export async function rows(
  db: DB,
  text: string,
  values: unknown[] = [],
): Promise<any[]> {
  return (await db.query(text, values)).rows;
}
export async function one(
  db: DB,
  text: string,
  values: unknown[] = [],
): Promise<any> {
  return (await rows(db, text, values))[0];
}
export async function migrate() {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(20260930)");
    await db.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const root = join(__dirname, "../src");
    const files = [
      "schema.sql",
      ...readdirSync(join(root, "migrations"))
        .filter((f) => /^\d+_.+\.sql$/.test(f))
        .sort()
        .map((f) => "migrations/" + f),
    ];
    for (const name of files) {
      const sql = readFileSync(join(root, name), "utf8").replace(/\r\n/g, "\n");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const applied = await one(
        db,
        "SELECT checksum FROM schema_migrations WHERE name=$1",
        [name],
      );
      if (applied && applied.checksum !== checksum)
        throw new Error(`Migration checksum mismatch: ${name}`);
      if (applied) continue;
      await db.query(sql);
      await db.query(
        "INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)",
        [name, checksum],
      );
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
// Account-wide and safety mutations take the exclusive barrier. A two-person
// operation takes the shared side first, then the same ordered account locks
// for both directions. Disjoint pairs can run concurrently. Never acquire
// the exclusive barrier from inside a pair transaction.
export function tx<T>(fn: (db: PoolClient) => Promise<T>) {
  return transaction(fn, "exclusive");
}
// Personal writes serialize with decisions involving this account, while
// blocks, deletion and moderator changes keep the exclusive safety barrier.
export function accountTx<T>(
  actor: string,
  fn: (db: PoolClient) => Promise<T>,
) {
  return transaction(fn, [actor]);
}
export function pairTx<T>(
  a: string,
  b: string,
  fn: (db: PoolClient) => Promise<T>,
) {
  return transaction(fn, [a, b]);
}
export function readTx<T>(fn: (db: PoolClient) => Promise<T>) {
  return transaction(fn, "read");
}
async function transaction<T>(
  fn: (db: PoolClient) => Promise<T>,
  mode: "read" | "exclusive" | [string] | [string, string],
): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query(
      mode === "read"
        ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        : "BEGIN",
    );
    if (mode === "exclusive")
      await db.query("SELECT pg_advisory_xact_lock(20260929)");
    if (Array.isArray(mode)) {
      await db.query("SELECT pg_advisory_xact_lock_shared(20260929)");
      // Sort lock IDs (including hash collisions), not caller-provided strings.
      await db.query(
        "SELECT pg_advisory_xact_lock(20260929, k) FROM (SELECT DISTINCT hashtext(id::text) AS k FROM unnest($1::uuid[]) AS ids(id) ORDER BY k) locks",
        [mode],
      );
    }
    const result = await fn(db);
    await db.query("COMMIT");
    return result;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
// Expressions are trusted server-side aliases/placeholders, never user input.
// Keep this predicate aligned with matched(): self access, current mutual match,
// ready accounts, demo isolation, suspension and either direction of block.
export function matchVisibilitySql(actor: string, target: string) {
  return `(${actor}=${target} OR EXISTS (
    SELECT 1 FROM connections visibility_connection
    JOIN users visibility_actor ON visibility_actor.id=${actor}
    JOIN users visibility_target ON visibility_target.id=${target}
    WHERE visibility_connection.a=LEAST(${actor},${target})
      AND visibility_connection.b=GREATEST(${actor},${target})
      AND visibility_connection.state='matched'
      AND NOT visibility_actor.suspended AND NOT visibility_target.suspended
      AND visibility_actor.demo=visibility_target.demo
      AND (visibility_actor.demo OR (visibility_actor.email_verified_at IS NOT NULL AND visibility_actor.onboarded_at IS NOT NULL))
      AND (visibility_target.demo OR (visibility_target.email_verified_at IS NOT NULL AND visibility_target.onboarded_at IS NOT NULL))
      AND NOT EXISTS (SELECT 1 FROM blocks visibility_block
        WHERE (visibility_block.actor=${actor} AND visibility_block.target=${target})
           OR (visibility_block.actor=${target} AND visibility_block.target=${actor}))
  ))`;
}
export async function matched(db: DB, a: string, b: string): Promise<boolean> {
  if (a === b) return true;
  return !!(await one(
    db,
    `SELECT 1 WHERE ${matchVisibilitySql("$1::uuid", "$2::uuid")}`,
    [a, b],
  ));
}
export async function requireMatch(db: DB, a: string, b: string) {
  if (a === b || !(await matched(db, a, b)))
    throw new ForbiddenException("An active mutual match is required.");
}
export const publicFields = `id,name,EXTRACT(YEAR FROM age(birth_date))::int AS age,city,bio,intent,interests,prompt,gender,avatar_id,color,demo,languages,hobbies,profession,education,lifestyle`;
export async function profile(db: DB, id: string) {
  return one(
    db,
    `SELECT ${publicFields} FROM users WHERE id=$1 AND NOT suspended`,
    [id],
  );
}
