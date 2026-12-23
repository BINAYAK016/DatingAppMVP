import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import {
  pool,
  one,
  profile,
  requireMatch,
  rows,
  tx,
  pairTx,
  matchVisibilitySql,
} from "./db";
import { text, uuid } from "./validation";
import { notify, ownMedia } from "./social";

import { projectGame, readiness } from "./games";
import { projectPosts } from "./moments";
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
function wake(c: Channel, contentChanged = true) {
  if (contentChanged) c.cursor = randomUUID();
  for (const notify of c.listeners) notify();
}
export function subscribeChat(
  actor: string,
  target: string,
  callback: () => void,
) {
  const c = channel(actor, target);
  c.listeners.add(callback);
  return () => {
    c.listeners.delete(callback);
  };
}
export async function chatSignal(actor: string, target: string) {
  const c = channel(actor, target);
  const active = (c.typing.get(target) ?? 0) > Date.now();
  const result = await one(
    pool,
    `SELECT $3::boolean AND bool_and(typing_visible AND messages_enabled) AS typing FROM users
 WHERE id=ANY($1::uuid[]) AND ${matchVisibilitySql("$2::uuid", "$4::uuid")} HAVING count(*)=2`,
    [[actor, target], actor, active, target],
  );
  if (!result) throw new ForbiddenException();
  return { cursor: c.cursor, typing: result.typing };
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
  // Recheck access after waiting. A block can happen during a long poll.
  await requireMatch(pool, actor, target);
  const active = (c.typing.get(target) ?? 0) > Date.now();
  const allowed =
    active &&
    (await one(
      pool,
      `SELECT bool_and(typing_visible AND messages_enabled) AS enabled FROM users
      WHERE id=ANY($1::uuid[]) AND ${matchVisibilitySql("$2::uuid", "$3::uuid")}`,
      [[actor, target], actor, target],
    ));
  return {
    changed: c.cursor !== cursor,
    typing: !!(allowed && allowed.enabled),
  };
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
    wake(c, false);
  }
  return { ok: true };
}
export async function chatPreference(
  actor: string,
  target: string,
  body: unknown,
) {
  const p = z
    .object({ pinned: z.boolean().optional(), muted: z.boolean().optional() })
    .strict()
    .parse(body);
  return pairTx(actor, target, async (db) => {
    await requireMatch(db, actor, target);
    return one(
      db,
      `INSERT INTO chat_preferences(owner,peer,pinned,muted)
    VALUES($1,$2,coalesce($3::boolean,false),coalesce($4::boolean,false))
    ON CONFLICT(owner,peer) DO UPDATE SET pinned=coalesce($3,chat_preferences.pinned),muted=coalesce($4,chat_preferences.muted) RETURNING muted,pinned`,
      [actor, target, p.pinned ?? null, p.muted ?? null],
    );
  });
}
export async function changeMessage(
  actor: string,
  target: string,
  body: unknown,
) {
  const input = z
    .discriminatedUnion("action", [
      z.object({
        id: uuid,
        action: z.literal("edit"),
        body: z.string().trim().min(1).max(2000),
      }),
      z.object({ id: uuid, action: z.literal("unsend") }),
      z.object({ id: uuid, action: z.literal("hide") }),
    ])
    .parse(body);
  await pairTx(actor, target, async (db) => {
    await requireMatch(db, actor, target);
    const result =
      input.action === "edit"
        ? await db.query(
            `UPDATE messages SET body=$4,edited_at=now() WHERE id=$1 AND sender=$2 AND recipient=$3 AND NOT sender_hidden AND unsent_at IS NULL AND post_id IS NULL AND created_at>now()-interval '15 minutes' AND EXISTS(SELECT 1 FROM users WHERE id=$3 AND messages_enabled)`,
            [input.id, actor, target, input.body],
          )
        : input.action === "hide"
          ? await db.query(
              `UPDATE messages SET sender_hidden=sender_hidden OR sender=$2,recipient_hidden=recipient_hidden OR recipient=$2 WHERE id=$1 AND ((sender=$2 AND recipient=$3) OR (sender=$3 AND recipient=$2))`,
              [input.id, actor, target],
            )
          : await db.query(
              `UPDATE messages SET body='',media_id=NULL,post_id=NULL,reply_to=NULL,recipient_reaction=NULL,edited_at=NULL,unsent_at=now() WHERE id=$1 AND sender=$2 AND recipient=$3 AND unsent_at IS NULL`,
              [input.id, actor, target],
            );
    if (!result.rowCount)
      throw new BadRequestException("This message can no longer be changed.");
  });
  wake(channel(actor, target));
  return { ok: true };
}
// The receiving client acknowledges message data, then visible rows. A
// sender cannot mark their own messages as delivered or seen.
export async function acknowledgeMessages(
  actor: string,
  target: string,
  body: unknown,
) {
  const input = z
    .object({
      delivered: z.array(uuid).max(100),
      seen: z.array(uuid).max(100),
    })
    .strict()
    .parse(body);
  const ids = [...new Set([...input.delivered, ...input.seen])];
  const changed = await pairTx(actor, target, async (db) => {
    await requireMatch(db, actor, target);
    const delivered = await db.query(
      `UPDATE messages SET delivered_at=now()
        WHERE recipient=$1 AND sender=$2 AND id=ANY($3::uuid[])
          AND NOT recipient_hidden AND unsent_at IS NULL
          AND delivered_at IS NULL`,
      [actor, target, ids],
    );
    const seen = await db.query(
      `UPDATE messages SET read_at=now()
        WHERE recipient=$1 AND sender=$2 AND id=ANY($3::uuid[])
          AND NOT recipient_hidden AND unsent_at IS NULL AND read_at IS NULL`,
      [actor, target, input.seen],
    );
    const consent =
      seen.rowCount &&
      (await one(
        db,
        "SELECT bool_and(read_receipts) AS receipts FROM users WHERE id=ANY($1::uuid[])",
        [[actor, target]],
      ));
    return !!delivered.rowCount || !!(seen.rowCount && consent?.receipts);
  });
  if (changed) wake(channel(actor, target));
  return { ok: true };
}

// Loaded history can predate the current 50-row page. Revalidate its
// editable message fields when the conversation changes.
export async function messageStatus(
  actor: string,
  target: string,
  body: unknown,
) {
  const input = z
    .object({ ids: z.array(uuid).max(100) })
    .strict()
    .parse(body);
  return pairTx(actor, target, async (db) => {
    await requireMatch(db, actor, target);
    const consent = await one(
      db,
      "SELECT bool_and(read_receipts) AS receipts FROM users WHERE id=ANY($1::uuid[])",
      [[actor, target]],
    );
    return rows(
      db,
      `SELECT m.id,m.body,m.media_id,m.post_id,m.reply_to,m.unsent_at,m.edited_at,m.delivered_at,
      CASE WHEN $4::boolean THEN m.read_at END AS read_at,
      m.recipient_reaction, CASE WHEN orig.unsent_at IS NOT NULL THEN 'Message removed' ELSE left(orig.body,120) END AS reply_body,
      m.recipient=$1 AND m.read_at IS NULL AND m.unsent_at IS NULL AS unread
      FROM messages m LEFT JOIN messages orig ON orig.id=m.reply_to
      AND NOT ((orig.sender=$1 AND orig.sender_hidden) OR (orig.recipient=$1 AND orig.recipient_hidden))
      WHERE m.id=ANY($3::uuid[]) AND ((m.sender=$1 AND m.recipient=$2 AND NOT m.sender_hidden)
        OR (m.sender=$2 AND m.recipient=$1 AND NOT m.recipient_hidden))`,
      [actor, target, input.ids, consent.receipts],
    );
  });
}
export async function react(actor: string, target: string, body: unknown) {
  const input = z
    .object({
      id: uuid,
      reaction: z.enum(["heart", "laugh", "surprise", "cheer"]).nullable(),
    })
    .parse(body);
  await pairTx(actor, target, async (db) => {
    await requireMatch(db, actor, target);
    if (
      !(await one(
        db,
        "UPDATE messages SET recipient_reaction=$4 WHERE unsent_at IS NULL AND id=$1 AND sender=$2 AND recipient=$3 AND ($4::text IS NULL OR EXISTS (SELECT 1 FROM users WHERE id=$2 AND messages_enabled AND interactions_enabled)) RETURNING id",
        [input.id, target, actor, input.reaction],
      ))
    )
      throw new NotFoundException("Reaction unavailable.");
  });
  wake(channel(actor, target));
  return { ok: true };
}
// A page token is a bandwidth hint only. Keep version stamps, never message
// content. On restart, eviction or a consent change we send a normal page.
type Head = {
  actor: string;
  target: string;
  receipts: boolean;
  versions: Map<string, string>;
  expires: number;
};
const heads = new Map<string, Head>();
export async function conversation(
  actor: string,
  target: string,
  before?: string,
  beforeId?: string,
  since?: string,
  explicitReceipts = false,
) {
  let signalReceipt = false;
  const result = await pairTx(actor, target, async (db) => {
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
      SELECT id,created_at,'message' AS type,
        CASE WHEN post_id IS NULL AND reply_to IS NULL THEN xmin::text END AS stamp
        FROM messages WHERE (sender=$1 AND recipient=$2 AND NOT sender_hidden) OR (sender=$2 AND recipient=$1 AND NOT recipient_hidden)
      UNION ALL SELECT id,created_at,'snap',NULL FROM snaps WHERE ((sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1)) AND expires_at>now()-interval '7 days'
      UNION ALL SELECT id,created_at,'game',NULL FROM games WHERE (host=$1 AND guest=$2) OR (host=$2 AND guest=$1)
      UNION ALL SELECT id,created_at,'plan',NULL FROM plans WHERE (host=$1 AND guest=$2) OR (host=$2 AND guest=$1)
    ) t WHERE ($3::timestamptz IS NULL OR (created_at,id)<($3::timestamptz,COALESCE($4::uuid,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))) ORDER BY created_at DESC,id DESC LIMIT 50`,
      [actor, target, before || null, beforeId || null],
    );
    // Always re-project shares, reply previews, expiries, games and plans.
    // The head query also determines removals and exact pagination order.
    const prior = !before && since ? heads.get(since) : undefined;
    const delta =
      prior &&
      prior.actor === actor &&
      prior.target === target &&
      prior.receipts === consent.receipts &&
      prior.expires > Date.now()
        ? prior
        : undefined;
    const versions = new Map<string, string>();
    const changed = items.filter((item) => {
      if (!item.stamp) return true;
      versions.set(item.id, item.stamp);
      return delta?.versions.get(item.id) !== item.stamp;
    });
    const timeline = [];
    const messages = !changed.some((item) => item.type === "message")
      ? []
      : await rows(
          db,
          `SELECT m.*,media.kind,media.waveform, CASE WHEN original.unsent_at IS NOT NULL THEN 'Message removed' ELSE left(original.body,120) END AS reply_body
       FROM messages m LEFT JOIN media ON media.id=m.media_id
       LEFT JOIN messages original ON original.id=m.reply_to AND
       ((original.sender=m.sender AND original.recipient=m.recipient) OR
       (original.sender=m.recipient AND original.recipient=m.sender))
       AND NOT ((original.sender=$2 AND original.sender_hidden) OR (original.recipient=$2 AND original.recipient_hidden))
       WHERE m.id=ANY($1::uuid[])`,
          [changed.filter((i) => i.type === "message").map((i) => i.id), actor],
        );
    // Read each kind at most once per page, then replay the exact union order.
    const batches = new Map<string, Map<string, any>>();
    batches.set("message", new Map(messages.map((m) => [m.id, m])));
    for (const [kind, sql] of [
      [
        "snap",
        "SELECT id,sender,recipient,opened_at,expires_at,created_at,replay_allowed,replayed_at,expires_at<=now() AS expired FROM snaps WHERE id=ANY($1::uuid[])",
      ],
      [
        "game",
        "SELECT *,expires_at<=now() AS expired FROM games WHERE id=ANY($1::uuid[])",
      ],
      ["plan", "SELECT * FROM plans WHERE id=ANY($1::uuid[])"],
    ] as const) {
      const ids = items.filter((i) => i.type === kind).map((i) => i.id);
      if (ids.length)
        batches.set(
          kind,
          new Map((await rows(db, sql, [ids])).map((v) => [v.id, v])),
        );
    }
    const postIds = [
      ...new Set(messages.map((m) => m.post_id).filter(Boolean)),
    ];
    const posts = postIds.length
      ? await rows(
          db,
          `SELECT p.*,m.kind,to_char(p.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
      FROM posts p JOIN users u ON u.id=p.author LEFT JOIN media m ON m.id=p.media_id
      WHERE p.id=ANY($2::uuid[]) AND (p.author=$1 OR u.posts_visible) AND ${matchVisibilitySql("$1::uuid", "p.author")}`,
          [actor, postIds],
        )
      : [];
    const shared = new Map(
      (posts.length ? await projectPosts(db, actor, posts) : []).map((p) => [
        p.id,
        p,
      ]),
    );
    const unread: string[] = [];
    for (const item of changed) {
      let value = batches.get(item.type)?.get(item.id);
      if (!value) continue;
      if (item.type === "message") {
        if (value.recipient === actor) {
          value.unread = !value.read_at && !value.unsent_at;
          if (value.unread) unread.push(value.id);
        }
        if (!consent.receipts) delete value.read_at;
        delete value.sender_hidden;
        delete value.recipient_hidden;
        if (value.post_id) value.sharedPost = shared.get(value.post_id) ?? null;
      } else if (item.type === "game") value = projectGame(value, actor);
      // Preserve the union query's exact ordering key through per-type
      // hydration, whose pg Date conversion otherwise truncates microseconds.
      timeline.push({
        ...value,
        type: item.type,
        created_at: item.cursor_created_at,
      });
    }
    signalReceipt = !explicitReceipts && unread.length > 0;
    if (!explicitReceipts && unread.length)
      await db.query(
        "UPDATE messages SET read_at=now(),delivered_at=coalesce(delivered_at,now()) WHERE recipient=$1 AND sender=$2 AND read_at IS NULL AND id=ANY($3::uuid[])",
        [actor, target, unread],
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
    const pageToken = randomUUID();
    if (!before) {
      if (heads.size >= 1024) heads.delete(heads.keys().next().value!);
      heads.set(pageToken, {
        actor,
        target,
        receipts: consent.receipts,
        versions,
        expires: Date.now() + 120000,
      });
    }
    return {
      ...(!before ? { pageToken } : {}),
      ...(delta ? { order: items.map((i) => i.id).reverse() } : {}),
      muted: !!(
        await one(
          db,
          "SELECT muted FROM chat_preferences WHERE owner=$1 AND peer=$2",
          [actor, target],
        )
      )?.muted,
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
  if (signalReceipt) {
    const c = channel(actor, target);
    const unchanged = c.cursor === result.cursor;
    wake(c);
    if (unchanged) result.cursor = c.cursor;
  }
  return result;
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
  return pairTx(actor, target, async (db) => {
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
        "SELECT 1 FROM messages WHERE id=$1 AND unsent_at IS NULL AND ((sender=$2 AND recipient=$3 AND NOT sender_hidden) OR (recipient=$2 AND sender=$3 AND NOT recipient_hidden))",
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
    const {
      read_at: privateRead,
      recipient_hidden: privateHidden,
      sender_hidden: ownHidden,
      ...sent
    } = message;
    return sent;
  });
}
export async function sendSnap(actor: string, target: string, body: unknown) {
  const p = z
    .object({
      mediaId: uuid,
      caption: z.string().max(140),
      clientId: text(100).optional(),
      seconds: z
        .union([z.literal(3), z.literal(5), z.literal(10), z.literal(30)])
        .default(30),
      replay: z.boolean().default(false),
    })
    .parse(body);
  const result = await pairTx(actor, target, async (db) => {
    await requireMatch(db, actor, target);
    if (
      !(await one(db, "SELECT 1 FROM users WHERE id=$1 AND messages_enabled", [
        target,
      ]))
    )
      throw new ForbiddenException("This match has paused new messages.");
    await ownMedia(db, actor, p.mediaId, "snap:" + target);
    const sent = await one(
      db,
      `INSERT INTO snaps(id,sender,recipient,media_id,caption,client_id,seconds,replay_allowed) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(sender,recipient,client_id) DO NOTHING RETURNING id`,
      [
        randomUUID(),
        actor,
        target,
        p.mediaId,
        p.caption,
        p.clientId ?? null,
        p.seconds,
        p.replay,
      ],
    );
    if (!sent)
      return one(
        db,
        "SELECT id FROM snaps WHERE sender=$1 AND recipient=$2 AND client_id=$3",
        [actor, target, p.clientId],
      );
    await notify(db, target, actor, "snap", "A match sent you a snap.");
    return sent;
  });
  wake(channel(actor, target));
  return result;
}
export async function openSnap(actor: string, id: string, body: unknown = {}) {
  const p = z
    .object({
      replayToken: uuid.optional(),
      waitForDisplay: z.boolean().optional(),
    })
    .parse(body ?? {});
  const result = await tx(async (db) => {
    const snap = await one(
      db,
      `SELECT *,replay_until>now() AS immediate FROM snaps WHERE id=$1 AND recipient=$2 AND media_id IS NOT NULL AND expires_at>now() FOR UPDATE`,
      [id, actor],
    );
    if (
      !snap ||
      (snap.opened_at
        ? !(
            snap.immediate &&
            snap.replay_allowed &&
            !snap.replayed_at &&
            p.replayToken &&
            p.replayToken === snap.replay_token
          )
        : p.replayToken)
    )
      throw new NotFoundException("This snap is no longer available.");
    await requireMatch(db, actor, snap.sender);
    const m = await one(db, "SELECT kind FROM media WHERE id=$1", [
      snap.media_id,
    ]);
    const seconds = m.kind === "video" ? 30 : snap.seconds;
    const replayToken =
      snap.replay_allowed && !snap.opened_at ? randomUUID() : null;
    const view = await one(
      db,
      `UPDATE snaps SET opened_at=coalesce(opened_at,now()),replayed_at=CASE WHEN opened_at IS NOT NULL THEN now() END,
    viewing_id=$2,replay_token=$3,replay_until=NULL,started_at=CASE WHEN $4 THEN NULL ELSE now() END,
    view_until=least(expires_at,now()+make_interval(secs=>$5)) WHERE id=$1 RETURNING viewing_id,view_until`,
      [
        id,
        randomUUID(),
        replayToken,
        !!p.waitForDisplay,
        p.waitForDisplay ? seconds + 12 : seconds,
      ],
    );
    return {
      sender: snap.sender,
      mediaId: snap.media_id,
      kind: m.kind,
      viewingId: view.viewing_id,
      viewUntil: view.view_until,
      seconds,
      caption: snap.caption,
      replayToken,
    };
  });
  wake(channel(actor, result.sender));
  return result;
}
export async function startSnap(actor: string, id: string, body: unknown) {
  const { viewingId } = z.object({ viewingId: uuid }).parse(body);
  const snap = await one(
    pool,
    `UPDATE snaps SET started_at=now(), view_until=least(view_until,now()+make_interval(secs=>seconds)) WHERE id=$1 AND recipient=$2 AND viewing_id=$3 AND started_at IS NULL AND view_until>now() RETURNING view_until`,
    [id, actor, viewingId],
  );
  if (!snap) throw new NotFoundException("This snap is no longer available.");
  return { viewUntil: snap.view_until };
}
export async function closeSnap(actor: string, id: string, body: unknown = {}) {
  const p = z.object({ viewingId: uuid.optional() }).parse(body ?? {});
  const result = await one(
    pool,
    `UPDATE snaps SET view_until=least(view_until,now()),replay_until=CASE WHEN replay_token IS NOT NULL AND viewing_id=$3 THEN least(expires_at,view_until+interval '20 seconds',now()+interval '20 seconds') END,viewing_id=NULL
 WHERE id=$1 AND recipient=$2 AND viewing_id IS NOT NULL AND ($3::uuid IS NULL OR viewing_id=$3) RETURNING replay_until`,
    [id, actor, p.viewingId ?? null],
  );
  return { ok: true, replayUntil: result?.replay_until };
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
  return pairTx(actor, target, async (db) => {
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
