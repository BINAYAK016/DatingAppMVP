import { randomBytes, randomUUID, createHmac } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  HttpException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import { one, rows, pairTx, pool, requireMatch, DB } from "./db";
import { effectivePlan } from "./plan-access";
import { uuid } from "./validation";
import { notify } from "./social";

type Status =
  "ringing" | "active" | "completed" | "missed" | "declined" | "canceled";
type Call = {
  id: string;
  caller: string;
  callee: string;
  mode: "voice" | "video";
  state: Status;
  created: number;
  updated: number;
  deadline: number | null;
  seq: number;
  lastSeen: Record<string, number>;
  events: {
    seq: number;
    from: string;
    type: "offer" | "answer" | "ice";
    value: unknown;
  }[];
};
// Media signaling remains ephemeral and requires one API replica. History and
// usage are durable. A restart closes orphaned calls during initialization.
const calls = new Map<string, Call>();
const terminal = (c: Call) => c.state !== "ringing" && c.state !== "active";
let sweeping = false;
export async function initializeCalls() {
  await pool.query(
    "UPDATE call_history SET status=CASE WHEN status='ringing' THEN 'missed' ELSE 'completed' END, ended_at=LEAST(now(),COALESCE(deadline_at,now())) WHERE status IN ('ringing','active')",
  );
}
async function finish(c: Call, state: Status, at = Date.now(), db: DB = pool) {
  const updated = await db.query(
    "UPDATE call_history SET status=$2,ended_at=to_timestamp($3/1000.0) WHERE id=$1 AND status IN ('ringing','active') RETURNING id",
    [c.id, state, at],
  );
  if (state === "missed" && updated.rowCount)
    await notify(db, c.callee, c.caller, "missed_call", "A match called you and you missed it.");
  c.state = state;
  c.updated = at;
  c.events = [];
}
export async function sweepCalls() {
  if (sweeping) return;
  sweeping = true;
  try {
    const now = Date.now();
    for (const [id, c] of calls) {
      if (c.state === "ringing" && now >= c.created + 45000)
        await finish(c, "missed", c.created + 45000);
      else if (c.state === "active" && c.deadline && now >= c.deadline)
        await finish(c, "completed", c.deadline);
      else if (
        c.state === "active" &&
        Math.min(c.lastSeen[c.caller], c.lastSeen[c.callee]) + 30000 <= now
      )
        await finish(
          c,
          "completed",
          Math.min(c.lastSeen[c.caller], c.lastSeen[c.callee]) + 30000,
        );
      if (terminal(c) && now - c.updated > 15000) calls.delete(id);
    }
  } finally {
    sweeping = false;
  }
}
function enabled() {
  return process.env.CALLS_ENABLED !== "false";
}
export function iceServers() {
  const result: {
    urls: string | string[];
    username?: string;
    credential?: string;
  }[] = [
    { urls: process.env.CALLS_STUN_URL || "stun:stun.l.google.com:19302" },
  ];
  const urls = (process.env.CALLS_TURN_URLS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const secret = process.env.CALLS_TURN_SECRET;
  if (urls.length && secret) {
    const username =
      String(Math.floor(Date.now() / 1000) + 3600) +
      ":" +
      randomBytes(8).toString("hex");
    result.push({
      urls,
      username,
      credential: createHmac("sha1", secret).update(username).digest("base64"),
    });
  }
  return result;
}
function view(c: Call, actor: string, after = 0) {
  return {
    id: c.id,
    peer: actor === c.caller ? c.callee : c.caller,
    caller: c.caller,
    mode: c.mode,
    state:
      c.state === "completed" || c.state === "missed" || c.state === "canceled"
        ? "ended"
        : c.state,
    deadline: c.deadline,
    seq: c.seq,
    events: c.events.filter((e) => e.from !== actor && e.seq > after),
  };
}
function lookup(id: string, actor: string) {
  const c = calls.get(uuid.parse(id));
  if (!c || (c.caller !== actor && c.callee !== actor))
    throw new NotFoundException("Call ended or expired.");
  return c;
}
// Five minutes per UTC day, combined across voice/video and incoming/outgoing.
// Count only connected (accepted) time. Plus and Premium are unlimited.
async function remaining(db: DB, actor: string): Promise<number | null> {
  if ((await effectivePlan(db, actor)) !== "free") return null;
  const row = await one(
    db,
    "SELECT COALESCE(sum(GREATEST(0,extract(epoch FROM (LEAST(COALESCE(ended_at,now()),COALESCE(deadline_at,now()),now())-GREATEST(accepted_at,date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'))))),0) AS seconds FROM call_history WHERE (caller=$1 OR callee=$1) AND accepted_at IS NOT NULL AND COALESCE(ended_at,now())>date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'",
    [actor],
  );
  return Math.max(0, 300 - Number(row.seconds));
}
export async function startCall(actor: string, body: unknown) {
  const { peer, mode } = z
    .object({ peer: uuid, mode: z.enum(["voice", "video"]) })
    .strict()
    .parse(body);
  if (!enabled() || peer === actor)
    throw new ForbiddenException("Calls are unavailable.");
  await sweepCalls();
  return pairTx(actor, peer, async (db) => {
    await requireMatch(db, actor, peer);
    const left = await remaining(db, actor);
    if (left !== null && left <= 0)
      throw new HttpException(
        "Your free call allowance resets at midnight UTC.",
        429,
      );
    if (calls.size >= 200)
      throw new ServiceUnavailableException(
        "Calls are busy. Try again shortly.",
      );
    if (
      [...calls.values()].some(
        (c) =>
          !terminal(c) &&
          [c.caller, c.callee].some((id) => id === actor || id === peer),
      )
    )
      throw new BadRequestException("One of you is already in a call.");
    const now = Date.now();
    const c: Call = {
      id: randomUUID(),
      caller: actor,
      callee: peer,
      mode,
      state: "ringing",
      created: now,
      updated: now,
      deadline: null,
      seq: 0,
      events: [],
      lastSeen: { [actor]: now, [peer]: now },
    };
    await db.query(
      "INSERT INTO call_history(id,caller,callee,mode,status,created_at) VALUES($1,$2,$3,$4,'ringing',to_timestamp($5/1000.0))",
      [c.id, actor, peer, mode, now],
    );
    await notify(db, peer, actor, "call", "A match called you.");
    calls.set(c.id, c);
    return view(c, actor);
  });
}
export async function incomingCall(actor: string, peer?: string) {
  if (peer) uuid.parse(peer);
  await sweepCalls();
  const c = [...calls.values()].find(
    (c) =>
      c.callee === actor &&
      (!peer || c.caller === peer) &&
      c.state === "ringing",
  );
  if (!c) return { call: null };
  try {
    return await pairTx(actor, c.caller, async (db) => {
      await requireMatch(db, actor, c.caller);
      const user = await one(db, "SELECT name FROM users WHERE id=$1", [
        c.caller,
      ]);
      return {
        call:
          c.state === "ringing"
            ? { ...view(c, actor), name: user?.name || "Match" }
            : null,
      };
    });
  } catch {
    return { call: null };
  }
}
export async function callAction(actor: string, id: string, body: unknown) {
  const input = z
    .discriminatedUnion("action", [
      z.object({ action: z.enum(["accept", "decline", "end"]) }).strict(),
      z
        .object({
          action: z.literal("signal"),
          type: z.enum(["offer", "answer", "ice"]),
          value: z.unknown(),
        })
        .strict(),
    ])
    .parse(body);
  await sweepCalls();
  const c = lookup(id, actor),
    peer = c.caller === actor ? c.callee : c.caller;
  return pairTx(actor, peer, async (db) => {
    await requireMatch(db, actor, peer);
    if (input.action === "end") {
      if (!terminal(c))
        await finish(
          c,
          c.state === "ringing"
            ? actor === c.caller
              ? "canceled"
              : "missed"
            : "completed",
          Date.now(),
          db,
        );
    } else if (input.action === "accept" || input.action === "decline") {
      if (actor !== c.callee || c.state !== "ringing")
        throw new BadRequestException("Call is no longer ringing.");
      if (input.action === "decline")
        await finish(c, "declined", Date.now(), db);
      else {
        const [a, b] = await Promise.all([
          remaining(db, c.caller),
          remaining(db, c.callee),
        ]);
        const limits = [a, b].filter((n): n is number => n !== null);
        if (limits.some((n) => n <= 0)) {
          await finish(c, "missed", Date.now(), db);
          return {
            ...view(c, actor),
            unavailable: "A participant has used their free call allowance.",
          };
        }
        const now = Date.now(),
          deadline = limits.length ? now + Math.min(...limits) * 1000 : null;
        await db.query(
          "UPDATE call_history SET status='active',accepted_at=to_timestamp($2/1000.0),deadline_at=CASE WHEN $3::double precision IS NULL THEN NULL ELSE to_timestamp($3/1000.0) END WHERE id=$1",
          [id, now, deadline],
        );
        c.state = "active";
        c.deadline = deadline;
        c.lastSeen = { [c.caller]: now, [c.callee]: now };
      }
    } else if (input.action === "signal") {
      if (c.state !== "active")
        throw new BadRequestException("Call is not active.");
      if (
        (input.type === "offer" && actor !== c.caller) ||
        (input.type === "answer" && actor !== c.callee)
      )
        throw new ForbiddenException();
      if (
        !input.value ||
        typeof input.value !== "object" ||
        JSON.stringify(input.value).length > 24000 ||
        c.events.length >= 256
      )
        throw new BadRequestException("Invalid call signal.");
      c.events.push({
        seq: ++c.seq,
        from: actor,
        type: input.type,
        value: input.value,
      });
    }
    c.updated = Date.now();
    return view(c, actor);
  });
}
export async function readCall(actor: string, id: string, after: number) {
  await sweepCalls();
  const c = lookup(id, actor),
    peer = c.caller === actor ? c.callee : c.caller;
  return pairTx(actor, peer, async (db) => {
    await requireMatch(db, actor, peer);
    if (c.state === "active") c.lastSeen[actor] = Date.now();
    return {
      ...view(c, actor, Math.max(0, Math.floor(after || 0))),
      iceServers: iceServers(),
    };
  });
}
export async function callHistory(actor: string) {
  await sweepCalls();
  const items = await rows(
    pool,
    `SELECT h.id,h.mode,h.status,h.created_at,h.accepted_at,h.ended_at,
    CASE WHEN h.caller=$1 THEN 'outgoing' ELSE 'incoming' END AS direction,
    u.id AS peer,u.name
    FROM call_history h JOIN users u ON u.id=CASE WHEN h.caller=$1 THEN h.callee ELSE h.caller END
    WHERE (h.caller=$1 OR h.callee=$1)
    AND NOT u.suspended AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.actor=$1 AND b.target=u.id) OR (b.target=$1 AND b.actor=u.id))
    AND EXISTS(SELECT 1 FROM connections c WHERE c.a=LEAST($1::uuid,u.id) AND c.b=GREATEST($1::uuid,u.id) AND c.state='matched')
    ORDER BY h.created_at DESC,h.id DESC LIMIT 100`,
    [actor],
  );
  return { items, remainingSeconds: await remaining(pool, actor) };
}
