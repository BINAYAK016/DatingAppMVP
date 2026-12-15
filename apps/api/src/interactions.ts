import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { pool, one, profile, requireMatch, rows, tx, DB } from "./db";
import { gameCatalog, text, uuid } from "./validation";
import { notify, ownMedia } from "./social";

import { projectGame, readiness } from "./games";
import { postDetail } from "./moments";
// In-process wakeups carry no message content. A fresh authenticated read
// follows each wakeup. Timeouts also reconcile restarts or other workers.
type Channel = {
  cursor: string;
  expires: number;
  listeners: Set<() => void>;
  typing: Map<string, number>;
};
const channels = new Map<string, Channel>();
function channel(a: string, b: string) {
  const key = [a, b].sort().join(":");
  let value = channels.get(key);
  if (!value) {
    value = {
      cursor: randomUUID(),
      expires: 0,
      listeners: new Set(),
      typing: new Map(),
    };
    channels.set(key, value);
  }
  value.expires = Date.now() + 60000;
  return value;
}
setInterval(() => {
  for (const [key, c] of channels)
    if (c.expires < Date.now() && !c.listeners.size) channels.delete(key);
}, 30000).unref();
function wake(c: Channel) {
  c.cursor = randomUUID();
  for (const notify of c.listeners) notify();
}
export async function awaitChanges(
  actor: string,
  target: string,
  cursor: string,
) {
  await requireMatch(pool, actor, target);
  const c = channel(actor, target);
  if (c.cursor === cursor && c.listeners.size < 16)
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        c.listeners.delete(done);
        resolve();
      };
      const timer = setTimeout(done, 8500);
      c.listeners.add(done);
    });
  return { changed: c.cursor !== cursor };
}
export async function typing(actor: string, target: string) {
  await requireMatch(pool, actor, target);
  const consent = await one(
    pool,
    "SELECT bool_and(typing_visible AND messages_enabled) AS enabled FROM users WHERE id=ANY($1::uuid[])",
    [[actor, target]],
  );
  if (consent.enabled) {
    const c = channel(actor, target);
    c.typing.set(actor, Date.now() + 4500);
    wake(c);
  }
  return { ok: true };
}
export async function react(actor: string, target: string, body: unknown) {
  const input = z
    .object({
      id: uuid,
      reaction: z.enum(["heart", "laugh", "surprise", "cheer"]).nullable(),
    })
    .parse(body);
  await tx(async (db) => {
    await requireMatch(db, actor, target);
    if (
      !(await one(
        db,
        "UPDATE messages SET recipient_reaction=$4 WHERE id=$1 AND sender=$2 AND recipient=$3 AND ($4::text IS NULL OR EXISTS (SELECT 1 FROM users WHERE id=$2 AND messages_enabled AND interactions_enabled)) RETURNING id",
        [input.id, target, actor, input.reaction],
      ))
    )
      throw new NotFoundException("Reaction unavailable.");
  });
  wake(channel(actor, target));
  return { ok: true };
}
export async function conversation(
  actor: string,
  target: string,
  before?: string,
  beforeId?: string,
) {
  return tx(async (db) => {
    await requireMatch(db, actor, target);
    const c = channel(actor, target);
    const cursor = c.cursor;
    const consent = await one(
      db,
      "SELECT bool_and(read_receipts) AS receipts,bool_and(typing_visible AND messages_enabled) AS typing FROM users WHERE id=ANY($1::uuid[])",
      [[actor, target]],
    );
    const items = await rows(
      db,
      `SELECT t.*,to_char(t.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at FROM (
      SELECT id,created_at,'message' AS type FROM messages WHERE (sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1)
      UNION ALL SELECT id,created_at,'snap' FROM snaps WHERE ((sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1)) AND expires_at>now()
      UNION ALL SELECT id,created_at,'game' FROM games WHERE (host=$1 AND guest=$2) OR (host=$2 AND guest=$1)
      UNION ALL SELECT id,created_at,'plan' FROM plans WHERE (host=$1 AND guest=$2) OR (host=$2 AND guest=$1)
    ) t WHERE ($3::timestamptz IS NULL OR (created_at,id)<($3::timestamptz,COALESCE($4::uuid,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))) ORDER BY created_at DESC,id DESC LIMIT 50`,
      [actor, target, before || null, beforeId || null],
    );
    const timeline = [];
    const messages = await rows(
      db,
      `SELECT m.*,media.kind, left(original.body,120) AS reply_body
       FROM messages m LEFT JOIN media ON media.id=m.media_id
       LEFT JOIN messages original ON original.id=m.reply_to AND
       ((original.sender=m.sender AND original.recipient=m.recipient) OR
       (original.sender=m.recipient AND original.recipient=m.sender))
       WHERE m.id=ANY($1::uuid[])`,
      [items.filter((i) => i.type === "message").map((i) => i.id)],
    );
    const byId = new Map(messages.map((m) => [m.id, m]));
    for (const item of items) {
      let value;
      if (item.type === "message") {
        value = byId.get(item.id);
        if (!value) continue;
        if (!consent.receipts) delete value.read_at;
        if (value.post_id) {
          try {
            value.sharedPost = await postDetail(db, actor, value.post_id);
          } catch (e) {
            if (!(e instanceof NotFoundException)) throw e;
            value.sharedPost = null;
          }
        }
      } else if (item.type === "snap")
        value = await one(
          db,
          "SELECT id,sender,recipient,caption,opened_at,expires_at,created_at FROM snaps WHERE id=$1",
          [item.id],
        );
      else if (item.type === "game")
        value = projectGame(
          await one(
            db,
            "SELECT *,expires_at<=now() AS expired FROM games WHERE id=$1",
            [item.id],
          ),
          actor,
        );
      else value = await one(db, "SELECT * FROM plans WHERE id=$1", [item.id]);
      // Preserve the union query's exact ordering key through per-type
      // hydration, whose pg Date conversion otherwise truncates microseconds.
      timeline.push({
        ...value,
        type: item.type,
        created_at: item.cursor_created_at,
      });
    }
    await db.query(
      "UPDATE messages SET read_at=now() WHERE recipient=$1 AND sender=$2 AND read_at IS NULL AND id=ANY($3::uuid[])",
      [
        actor,
        target,
        items.filter((i) => i.type === "message").map((i) => i.id),
      ],
    );
    const gameRows = await rows(
      db,
      "SELECT *,expires_at<=now() AS expired FROM games WHERE (host=$1 AND guest=$2) OR (host=$2 AND guest=$1) ORDER BY created_at DESC LIMIT 20",
      [actor, target],
    );
    const milestone = await one(
      db,
      `SELECT CASE WHEN count(*)=2 THEN max(created_at) END AS connected_at,
      bool_or(kind='super') AS super_match FROM discovery_actions WHERE undone_at IS NULL AND kind IN ('like','super')
      AND ((actor=$1 AND target=$2) OR (actor=$2 AND target=$1))`,
      [actor, target],
    );
    return {
      connectedAt: milestone.connected_at,
      superMatch: milestone.super_match,
      cursor,
      receipts: consent.receipts,
      typing: consent.typing && (c.typing.get(target) ?? 0) > Date.now(),
      person: await profile(db, target),
      timeline: timeline.reverse(),
      hasMore: items.length === 50,
      games: gameRows.map((g) => projectGame(g, actor)),
      readiness: await readiness(db, actor, target),
    };
  });
}
export async function sendMessage(
  actor: string,
  target: string,
  body: unknown,
) {
  const p = z
    .object({
      body: z.string().trim().max(2000),
      mediaId: uuid.optional(),
      clientId: text(100),
      replyTo: uuid.optional(),
    })
    .refine((p) => p.body || p.mediaId, "Write a message or choose media.")
    .parse(body);
  return tx(async (db) => {
    await requireMatch(db, actor, target);
    if (
      !(await one(db, "SELECT 1 FROM users WHERE id=$1 AND messages_enabled", [
        target,
      ]))
    )
      throw new ForbiddenException("This match has paused new messages.");
    if (
      p.replyTo &&
      !(await one(
        db,
        "SELECT 1 FROM messages WHERE id=$1 AND ((sender=$2 AND recipient=$3) OR (recipient=$2 AND sender=$3))",
        [p.replyTo, actor, target],
      ))
    )
      throw new NotFoundException("Original message unavailable.");
    await ownMedia(db, actor, p.mediaId, "chat:" + target);
    const r = await one(
      db,
      `INSERT INTO messages(id,sender,recipient,body,client_id,media_id,reply_to) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(sender,recipient,client_id) DO NOTHING RETURNING *`,
      [
        randomUUID(),
        actor,
        target,
        p.body,
        p.clientId,
        p.mediaId || null,
        p.replyTo ?? null,
      ],
    );
    if (r)
      await notify(db, target, actor, "message", "A match sent you a message.");
    return (
      r ||
      (await one(
        db,
        "SELECT * FROM messages WHERE sender=$1 AND recipient=$2 AND client_id=$3",
        [actor, target, p.clientId],
      ))
    );
  }).then((message) => {
    const c = channel(actor, target);
    c.typing.delete(actor);
    wake(c);
    const { read_at: privateRead, ...sent } = message;
    return sent;
  });
}
export async function sendSnap(actor: string, target: string, body: unknown) {
  const p = z
    .object({ mediaId: uuid, caption: z.string().max(140) })
    .parse(body);
  return tx(async (db) => {
    await requireMatch(db, actor, target);
    if (
      !(await one(db, "SELECT 1 FROM users WHERE id=$1 AND messages_enabled", [
        target,
      ]))
    )
      throw new ForbiddenException("This match has paused new messages.");
    await ownMedia(db, actor, p.mediaId, "snap:" + target);
    const id = randomUUID();
    await db.query(
      "INSERT INTO snaps(id,sender,recipient,media_id,caption) VALUES($1,$2,$3,$4,$5)",
      [id, actor, target, p.mediaId, p.caption],
    );
    await notify(db, target, actor, "snap", "A match sent you a snap.");
    return { id };
  });
}
export async function openSnap(actor: string, id: string) {
  return tx(async (db) => {
    const snap = await one(
      db,
      "SELECT * FROM snaps WHERE id=$1 AND recipient=$2 AND expires_at>now() FOR UPDATE",
      [id, actor],
    );
    if (!snap || snap.opened_at)
      throw new NotFoundException("This snap is no longer available.");
    await requireMatch(db, actor, snap.sender);
    const updated = await one(
      db,
      `UPDATE snaps SET opened_at=now(),view_until=now()+interval '30 seconds' WHERE id=$1 RETURNING view_until`,
      [id],
    );
    const m = await one(db, "SELECT kind FROM media WHERE id=$1", [
      snap.media_id,
    ]);
    return {
      mediaId: snap.media_id,
      kind: m.kind,
      viewUntil: updated.view_until,
      caption: snap.caption,
    };
  });
}
export async function closeSnap(actor: string, id: string) {
  await tx(async (db) => {
    await db.query(
      "UPDATE snaps SET view_until=now() WHERE id=$1 AND recipient=$2",
      [id, actor],
    );
  });
  return { ok: true };
}
export async function proposeDate(
  actor: string,
  target: string,
  body: unknown,
) {
  const p = z
    .object({
      title: text(100),
      venue: z.string().trim().max(150).default(""),
      scheduledAt: z.iso.datetime({ offset: true }),
    })
    .refine((p) => new Date(p.scheduledAt) > new Date(), {
      message: "Choose a future time.",
    })
    .parse(body);
  return tx(async (db) => {
    await requireMatch(db, actor, target);
    const id = randomUUID();
    await db.query(
      "INSERT INTO plans(id,host,guest,title,venue,scheduled_at) VALUES($1,$2,$3,$4,$5,$6)",
      [id, actor, target, p.title, p.venue, p.scheduledAt],
    );
    await notify(db, target, actor, "date", "A match suggested a date.");
    return { id };
  });
}
export async function answerDate(actor: string, id: string, status: string) {
  if (!["accepted", "declined", "cancelled"].includes(status))
    throw new BadRequestException();
  return tx(async (db) => {
    const p = await one(db, "SELECT * FROM plans WHERE id=$1 FOR UPDATE", [id]);
    if (!p || ![p.host, p.guest].includes(actor)) throw new NotFoundException();
    await requireMatch(db, p.host, p.guest);
    if (status !== "cancelled" && (actor !== p.guest || p.state !== "proposed"))
      throw new ForbiddenException();
    if (["declined", "cancelled"].includes(p.state))
      throw new BadRequestException("This plan is closed.");
    await db.query("UPDATE plans SET state=$2 WHERE id=$1", [id, status]);
    return { ok: true };
  });
}
