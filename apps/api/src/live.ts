import { randomUUID } from "node:crypto";
import type { Server, IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { ServiceUnavailableException } from "@nestjs/common";
import { one, pool, requireMatch, matchVisibilitySql } from "./db";
import { digest } from "./auth";
import { chatSignal, subscribeChat } from "./interactions";

// Only this narrow server surface is used. Incoming frames can redeem a ticket
// once; the transport is not an API for sending or reading message bodies.
interface Socket {
  readyState: number;
  bufferedAmount: number;
  send(data: string): void;
  terminate(): void;
  close(code: number): void;
  on(event: "close" | "error", cb: () => void): void;
  on(event: "message", cb: (data: Buffer, binary: boolean) => void): void;
}
const { WebSocketServer } = require("ws") as {
  WebSocketServer: new (opts: {
    noServer: true;
    maxPayload: number;
    perMessageDeflate: false;
  }) => {
    handleUpgrade(
      req: IncomingMessage,
      socket: Duplex,
      head: Buffer,
      done: (ws: Socket) => void,
    ): void;
    close(): void;
  };
};
type Grant = { actor: string; hash: string; peer?: string; expires: number };
const grants = new Map<string, Grant>();
const revisions = new Map<string, string>();
const subscribers = new Map<string, Set<(mode: string) => void>>();
let online = false;
export function liveMetrics() {
  return {
    online,
    connections: Array.from(subscribers.values()).reduce(
      (n, set) => n + set.size,
      0,
    ),
  };
}
export function stateRevision(actor: string) {
  if (!online) return undefined;
  if (!revisions.has(actor)) {
    if (revisions.size >= 10000)
      revisions.delete(revisions.keys().next().value!);
    revisions.set(actor, randomUUID());
  }
  return revisions.get(actor);
}
function invalidate(actor: string, mode: string) {
  revisions.delete(actor);
  subscribers.get(actor)?.forEach((cb) => cb(mode));
}
export async function ticket(actor: string, token: string, peer?: string) {
  if (peer) await requireMatch(pool, actor, peer);
  if (!online || grants.size >= 2048) throw new ServiceUnavailableException();
  const key = randomUUID();
  grants.set(key, {
    actor,
    hash: digest(token),
    peer,
    expires: Date.now() + 15000,
  });
  return { ticket: key };
}
export function attachLive(server: Server) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 128,
    perMessageDeflate: false,
  });
  const clients = new Set<Socket>();
  let stopped = false;
  let release: (() => void) | undefined;
  const listen = async () => {
    if (stopped) return;
    const db = await pool.connect();
    if (stopped) {
      db.release();
      return;
    }
    let released = false;
    const drop = () => {
      if (released) return;
      released = true;
      online = false;
      revisions.clear();
      db.release(true);
      for (const ws of clients) ws.terminate();
      if (!stopped)
        setTimeout(() => void listen().catch(dropLater), 3000).unref();
    };
    release = drop;
    db.on("error", drop);
    db.on("end", drop);
    db.on("notification", ({ payload }) => {
      if (!payload || released) return;
      const [mode, id] = payload.split(":");
      if (mode === "audience") {
        if (!(subscribers.size || revisions.size)) return;
        // Only current, authorized matches receive social hints.
        void pool
          .query(
            `SELECT peer FROM (SELECT CASE WHEN a=$1 THEN b ELSE a END AS peer FROM connections WHERE (a=$1 OR b=$1) AND state='matched') people WHERE ${matchVisibilitySql("$1::uuid", "people.peer")}`,
            [id],
          )
          .then(({ rows }) => {
            for (const { peer } of rows) invalidate(peer, "social");
          })
          .catch(() => revisions.clear());
      } else invalidate(id, mode);
    });
    try {
      await db.query("LISTEN sangai_live");
      if (!released) online = true;
    } catch {
      drop();
    }
  };
  function dropLater() {
    if (!stopped)
      setTimeout(() => void listen().catch(dropLater), 3000).unref();
  }
  void listen().catch(dropLater);
  const sweep = setInterval(() => {
    for (const [id, g] of grants)
      if (g.expires <= Date.now()) grants.delete(id);
  }, 5000);
  sweep.unref();
  server.on("upgrade", (req, socket, head) => {
    if (req.url !== "/v1/live" || clients.size >= 512 || !online) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      clients.add(ws);
      let active = true,
        busy = false,
        pending = "";
      let off: (() => void) | undefined;
      let heartbeat: NodeJS.Timeout | undefined;
      const deadline = setTimeout(() => ws.terminate(), 5000);
      ws.on("error", () => ws.terminate());
      ws.on("close", () => {
        active = false;
        clients.delete(ws);
        clearTimeout(deadline);
        clearInterval(heartbeat);
        off?.();
      });
      let claimed = false;
      ws.on("message", (frame, binary) => {
        if (claimed || binary) return ws.terminate();
        claimed = true;
        const key = frame.toString();
        const grant = grants.get(key);
        grants.delete(key);
        if (!grant || grant.expires <= Date.now()) return ws.terminate();
        clearTimeout(deadline);
        const { actor, hash, peer } = grant;
        const group = subscribers.get(actor) ?? new Set();
        if (group.size >= 8) return ws.close(1008);
        subscribers.set(actor, group);
        const send = async (mode: string) => {
          if (!active) return;
          if (busy) {
            if (pending !== "reset" && (mode !== "ping" || !pending))
              pending = mode;
            return;
          }
          busy = true;
          try {
            const valid = await one(
              pool,
              "SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND u.id=$2 AND s.expires_at>now() AND NOT u.suspended",
              [hash, actor],
            );
            if (!valid) return ws.close(4001);
            const signal = peer
              ? await chatSignal(actor, peer)
              : { revision: stateRevision(actor) };
            if (active && ws.readyState === 1) {
              if (ws.bufferedAmount > 4096) return ws.terminate();
              ws.send(JSON.stringify({ mode, ...signal }));
            }
          } catch {
            ws.close(4003);
          } finally {
            busy = false;
            if (pending) {
              const next = pending;
              pending = "";
              void send(next);
            }
          }
        };
        const update = (mode: string) => {
          if (!peer || mode === "reset") void send(mode);
        };
        group.add(update);
        const removeChat = peer
          ? subscribeChat(actor, peer, () => void send("chat"))
          : undefined;
        off = () => {
          removeChat?.();
          group.delete(update);
          if (!group.size) subscribers.delete(actor);
        };
        heartbeat = setInterval(() => void send("ping"), 12000);
        void send("ready");
      });
    });
  });
  const close = () => {
    stopped = true;
    clearInterval(sweep);
    release?.();
    grants.clear();
    for (const ws of clients) ws.terminate();
    wss.close();
  };
  server.once("close", close);
  return () => {
    for (const ws of clients) ws.terminate();
  };
}
