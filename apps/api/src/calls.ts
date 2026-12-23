import { randomBytes, randomUUID, createHmac } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import { one, pairTx, pool, requireMatch } from "./db";
import { effectivePlan } from "./plan-access";
import { uuid } from "./validation";

type Call = {
  id: string;
  caller: string;
  callee: string;
  mode: "voice" | "video";
  state: "ringing" | "active" | "declined" | "ended";
  created: number;
  updated: number;
  seq: number;
  events: {
    seq: number;
    from: string;
    type: "offer" | "answer" | "ice";
    value: unknown;
  }[];
};
// Beta signaling is deliberately ephemeral. Restarting the API ends calls.
// A single API replica is required until a shared signaling store is configured.
const calls = new Map<string, Call>();
const terminal = (c: Call) => c.state === "ended" || c.state === "declined";
function prune() {
  const now = Date.now();
  for (const [id, c] of calls)
    if (
      now - c.created > 3600000 ||
      (c.state === "ringing" && now - c.created > 45000) ||
      (terminal(c) && now - c.updated > 15000)
    )
      calls.delete(id);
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
    state: c.state,
    seq: c.seq,
    events: c.events.filter((e) => e.from !== actor && e.seq > after),
  };
}
function lookup(id: string, actor: string) {
  prune();
  const c = calls.get(uuid.parse(id));
  if (!c || (c.caller !== actor && c.callee !== actor))
    throw new NotFoundException("Call ended or expired.");
  return c;
}
export async function startCall(actor: string, body: unknown) {
  const { peer, mode } = z
    .object({ peer: uuid, mode: z.enum(["voice", "video"]) })
    .strict()
    .parse(body);
  if (!enabled() || peer === actor)
    throw new ForbiddenException("Calls are unavailable.");
  return pairTx(actor, peer, async (db) => {
    await requireMatch(db, actor, peer);
    const demo = await one(db, "SELECT demo FROM users WHERE id=$1", [actor]);
    const beta =
      process.env.DEMO_MODE === "true" &&
      process.env.CALLS_BETA_DEMO !== "false" &&
      demo?.demo;
    if (!beta && (await effectivePlan(db, actor)) !== "premium")
      throw new ForbiddenException(
        "Sangai Premium is required to start a call.",
      );
    prune();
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
    const c: Call = {
      id: randomUUID(),
      caller: actor,
      callee: peer,
      mode,
      state: "ringing",
      created: Date.now(),
      updated: Date.now(),
      seq: 0,
      events: [],
    };
    calls.set(c.id, c);
    return view(c, actor);
  });
}
export async function incomingCall(actor: string, peer: string) {
  uuid.parse(peer);
  return pairTx(actor, peer, async (db) => {
    await requireMatch(db, actor, peer);
    prune();
    const c = [...calls.values()].find(
      (c) => c.callee === actor && c.caller === peer && c.state === "ringing",
    );
    return { call: c ? view(c, actor) : null };
  });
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
  const c = lookup(id, actor);
  const peer = c.caller === actor ? c.callee : c.caller;
  return pairTx(actor, peer, async (db) => {
    await requireMatch(db, actor, peer);
    if (input.action === "end") {
      c.state = "ended";
      c.events = [];
    } else if (input.action === "accept" || input.action === "decline") {
      if (actor !== c.callee || c.state !== "ringing")
        throw new BadRequestException("Call is no longer ringing.");
      c.state = input.action === "accept" ? "active" : "declined";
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
  const c = lookup(id, actor);
  const peer = c.caller === actor ? c.callee : c.caller;
  return pairTx(actor, peer, async (db) => {
    await requireMatch(db, actor, peer);
    return {
      ...view(c, actor, Math.max(0, Math.floor(after || 0))),
      iceServers: iceServers(),
    };
  });
}
