import { randomUUID } from "node:crypto";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { cities, uuid, text } from "./validation";
import {
  pool,
  tx,
  readTx,
  one,
  rows,
  requireMatch,
  matchVisibilitySql,
} from "./db";
import { allowedPost, notify } from "./social";
import { projectPosts } from "./moments";

export async function presence(actor: string, raw: unknown) {
  const p = z
    .object({
      enabled: z.boolean(),
      area: z.enum(cities).optional(),
      confirmed: z.boolean().default(false),
    })
    .parse(raw);
  return tx(async (db) => {
    if (p.enabled && (!p.area || !p.confirmed))
      throw new BadRequestException(
        "Confirm your approximate area before sharing.",
      );
    if (p.enabled)
      await db.query(
        "INSERT INTO area_presence(user_id,area,expires_at) VALUES($1,$2,now()+interval '2 hours') ON CONFLICT(user_id) DO UPDATE SET area=$2,expires_at=now()+interval '2 hours',updated_at=now()",
        [actor, p.area],
      );
    else {
      await db.query("DELETE FROM area_presence WHERE user_id=$1", [actor]);
      await db.query(
        "UPDATE posts SET nearby_area=NULL,nearby_until=NULL WHERE author=$1",
        [actor],
      );
    }
    return { ok: true };
  });
}
export async function nearby(
  actor: string,
  peer?: string,
  presenceOnly = false,
) {
  return readTx(async (db) => {
    const mine = await one(
      db,
      "SELECT area,expires_at FROM area_presence WHERE user_id=$1 AND expires_at>now()",
      [actor],
    );
    if (peer) {
      await requireMatch(db, actor, peer);
      const other =
        mine &&
        (await one(
          db,
          "SELECT 1 FROM area_presence WHERE user_id=$1 AND area=$2 AND expires_at>now()",
          [peer, mine.area],
        ));
      return { nearby: !!other, area: other ? mine.area : null, mine };
    }
    if (presenceOnly) return { mine };
    const posts = await rows(
      db,
      `SELECT p.*,m.kind FROM posts p JOIN users u ON u.id=p.author LEFT JOIN media m ON m.id=p.media_id
   WHERE p.nearby_until>now() AND u.posts_visible AND ${matchVisibilitySql("$1::uuid", "p.author")}
   ORDER BY p.created_at DESC LIMIT 30`,
      [actor],
    );
    return { mine, posts: await projectPosts(db, actor, posts) };
  });
}
export async function postNearby(actor: string, id: string, raw: unknown) {
  const d = z
    .object({
      enabled: z.boolean(),
      area: z.enum(cities).optional(),
      confirmed: z.boolean().default(false),
    })
    .parse(raw);
  return tx(async (db) => {
    const p = await allowedPost(db, actor, id);
    if (p.author !== actor) throw new NotFoundException();
    if (d.enabled && (!d.confirmed || !d.area))
      throw new BadRequestException("Confirm sharing your approximate area.");
    await db.query(
      "UPDATE posts SET nearby_area=$2,nearby_until=CASE WHEN $2::text IS NOT NULL THEN now()+interval '2 hours' END WHERE id=$1",
      [id, d.enabled ? d.area : null],
    );
    return { ok: true };
  });
}
export async function commentVisibility(
  actor: string,
  id: string,
  raw: unknown,
) {
  const shared = z.boolean().parse((raw as any).public);
  return tx(async (db) => {
    const c = await one(
      db,
      "SELECT c.*,p.author AS poster FROM comments c JOIN posts p ON p.id=c.post_id WHERE c.id=$1 AND p.author=$2",
      [id, actor],
    );
    if (!c) throw new NotFoundException();
    await allowedPost(db, actor, c.post_id);
    await db.query("UPDATE comments SET public_to_matches=$2 WHERE id=$1", [
      id,
      shared,
    ]);
    return { ok: true };
  });
}
export async function replyToMoment(actor: string, id: string, raw: unknown) {
  const p = z.object({ body: text(500), clientId: uuid }).parse(raw);
  return tx(async (db) => {
    const post = await allowedPost(db, actor, id);
    await requireMatch(db, actor, post.author);
    if (actor === post.author)
      throw new BadRequestException("Reply to one of your matches.");
    if (
      !(await one(db, "SELECT 1 FROM users WHERE id=$1 AND messages_enabled", [
        post.author,
      ]))
    )
      throw new BadRequestException("This match has paused messages.");
    const prior = await one(
      db,
      "SELECT id,body,post_id FROM messages WHERE sender=$1 AND recipient=$2 AND client_id=$3",
      [actor, post.author, p.clientId],
    );
    if (prior) {
      if (prior.body !== p.body || prior.post_id !== id)
        throw new BadRequestException(
          "This retry belongs to a different reply.",
        );
      return { id: prior.id, target: post.author };
    }
    const message = randomUUID();
    await db.query(
      "INSERT INTO messages(id,sender,recipient,client_id,body,post_id) VALUES($1,$2,$3,$4,$5,$6)",
      [message, actor, post.author, p.clientId, p.body, id],
    );
    await notify(
      db,
      post.author,
      actor,
      "message",
      "A match replied to your moment.",
    );
    return { id: message, target: post.author };
  });
}
export async function buildRecaps() {
  await tx(async (db) => {
    // One atomic statement, including on concurrent restarts. A deleted recap
    // still owns its week, so a retry cannot republish it.
    await db.query(`WITH boundary AS (
      SELECT date_trunc('week',now() AT TIME ZONE 'UTC') AS monday
    ), ranked AS (
      SELECT author,id,row_number() OVER (PARTITION BY author ORDER BY created_at DESC,id DESC) AS n
      FROM posts,boundary WHERE created_at >= (monday-interval '1 week') AT TIME ZONE 'UTC'
        AND created_at < monday AT TIME ZONE 'UTC'
    ), created AS (
      INSERT INTO weekly_recaps(id,owner,week_start)
      SELECT gen_random_uuid(),author,(monday-interval '1 week')::date FROM ranked,boundary WHERE n=1
      ON CONFLICT(owner,week_start) DO NOTHING RETURNING id,owner
    ) INSERT INTO recap_items(recap_id,post_id,position)
      SELECT created.id,ranked.id,(ranked.n-1)::integer FROM created JOIN ranked ON ranked.author=created.owner WHERE ranked.n<=5`);
  });
}
export async function recaps(actor: string, owner = actor, summary = false) {
  return readTx(async (db) => {
    if (actor !== owner) await requireMatch(db, actor, owner);
    const list = await rows(
      db,
      `SELECT id,owner,to_char(week_start,'YYYY-MM-DD') AS week_start,shared
      FROM weekly_recaps WHERE owner=$1 AND deleted_at IS NULL AND (owner=$2 OR shared) ORDER BY week_start DESC LIMIT 12`,
      [owner, actor],
    );
    if (!list.length) return [];
    const items = await rows(
      db,
      `SELECT i.recap_id,${summary ? "p.id" : "p.*,m.kind"}
      FROM recap_items i JOIN posts p ON p.id=i.post_id JOIN users u ON u.id=p.author
      ${summary ? "" : "LEFT JOIN media m ON m.id=p.media_id"}
      WHERE i.recap_id=ANY($1::uuid[]) AND (p.author=$2 OR u.posts_visible) AND ${matchVisibilitySql("$2::uuid", "p.author")} ORDER BY i.position`,
      [list.map((r) => r.id), actor],
    );
    if (!items.length) return [];
    if (summary) {
      for (const recap of list) {
        const count = items.filter((i) => i.recap_id === recap.id).length;
        if (count) return [{ ...recap, count }];
      }
      return [];
    }
    const posts = await projectPosts(
      db,
      actor,
      items.map(({ recap_id, ...p }) => p),
    );
    const groups = new Map<string, typeof posts>();
    items.forEach((item, i) => {
      const group = groups.get(item.recap_id) ?? [];
      group.push(posts[i]);
      groups.set(item.recap_id, group);
    });
    return list
      .filter((r) => groups.has(r.id))
      .map((r) => ({ ...r, moments: groups.get(r.id) }));
  });
}
export async function updateRecap(actor: string, id: string, raw: unknown) {
  const d = z
    .object({ shared: z.boolean().optional(), deleted: z.boolean().optional() })
    .parse(raw);
  return tx(async (db) => {
    const r = await db.query(
      "UPDATE weekly_recaps SET shared=COALESCE($3,shared),deleted_at=CASE WHEN $4::boolean THEN now() ELSE deleted_at END WHERE id=$1 AND owner=$2 AND deleted_at IS NULL RETURNING id",
      [id, actor, d.shared ?? null, d.deleted ?? false],
    );
    if (!r.rowCount) throw new NotFoundException();
    return { ok: true };
  });
}
