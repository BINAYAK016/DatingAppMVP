import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, ChildProcess } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { resolve } from "node:path";
import { dropIsolatedDatabase } from "./database-cleanup";

const base =
  process.env.TEST_DATABASE_URL ||
  "postgres://sangai:local-beta-only@localhost:15432/sangai";
const admin = new Pool({ connectionString: base });
const name = "sangai_test_" + randomUUID().replaceAll("-", "");
const url = new URL(base);
url.pathname = "/" + name;
const db = new Pool({ connectionString: url.toString() });
const port = Number(process.env.CALLS_TEST_PORT || 4117);
let server: ChildProcess,
  logs = "";
type User = { id: string; token: string };
before(async () => {
  await admin.query("CREATE DATABASE " + name);
  server = spawn(process.execPath, ["dist/main.js"], {
    cwd: resolve("."),
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: url.toString(),
      ENABLE_DEMO: "false",
      DEMO_MODE: "true",
      CALLS_BETA_DEMO: "true",
      CALLS_ENABLED: "true",
      ENABLE_PUSH: "false",
      OTP_HASH_SECRET: randomBytes(32).toString("hex"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", (b) => {
    logs += b;
  });
  server.stderr?.on("data", (b) => {
    logs += b;
  });
  let ready = false;
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch("http://127.0.0.1:" + port + "/ready")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready, logs);
});
after(async () => {
  if (server && server.exitCode === null) {
    const done = new Promise<void>((r) => server.once("exit", () => r()));
    server.kill();
    await done;
  }
  await db.end();
  await dropIsolatedDatabase(admin, name);
  await admin.end();
});
async function user(): Promise<User> {
  const id = randomUUID(),
    token = randomBytes(32).toString("hex");
  await db.query(
    "INSERT INTO users(id,email,password_hash,name,birth_date,city,demo) VALUES($1,$2,'unused','Synthetic caller','1990-01-01','Kathmandu',true)",
    [id, id + "@example.test"],
  );
  await db.query(
    "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",
    [createHash("sha256").update(token).digest("hex"), id],
  );
  return { id, token };
}
async function match() {
  const a = await user(),
    b = await user();
  await db.query(
    "INSERT INTO connections(a,b,sender,state) VALUES(LEAST($1::uuid,$2::uuid),GREATEST($1::uuid,$2::uuid),$1,'matched')",
    [a.id, b.id],
  );
  return { a, b };
}
async function api(u: User, path: string, body?: unknown) {
  const r = await fetch("http://127.0.0.1:" + port + "/v1" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: "Bearer " + u.token,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, data: (await r.json()) as any };
}
test("matched beta callers consent, exchange only participant signals, and end", async () => {
  const { a, b } = await match(),
    outsider = await user();
  assert.equal(
    (await api(a, "/calls", { peer: outsider.id, mode: "voice" })).status,
    403,
  );
  const start = await api(a, "/calls", { peer: b.id, mode: "video" });
  assert.equal(start.status, 201);
  const id = start.data.id;
  assert.equal((await api(outsider, "/calls/" + id)).status, 404);
  assert.equal((await api(b, "/calls/incoming?peer=" + a.id)).data.call.id, id);
  assert.equal(
    (await api(a, "/calls/" + id, { action: "accept" })).status,
    400,
  );
  assert.equal(
    (
      await api(a, "/calls/" + id, {
        action: "signal",
        type: "offer",
        value: { sdp: "test" },
      })
    ).status,
    400,
  );
  assert.equal(
    (await api(b, "/calls/" + id, { action: "accept" })).status,
    201,
  );
  assert.equal(
    (
      await api(a, "/calls/" + id, {
        action: "signal",
        type: "offer",
        value: { sdp: "test" },
      })
    ).status,
    201,
  );
  assert.equal((await api(b, "/calls/" + id)).data.events[0].type, "offer");
  assert.equal(
    (
      await api(b, "/calls/" + id, {
        action: "signal",
        type: "answer",
        value: { sdp: "answer" },
      })
    ).status,
    201,
  );
  assert.equal((await api(a, "/calls/" + id)).data.events[0].type, "answer");
  assert.equal((await api(a, "/calls/" + id, { action: "end" })).status, 201);
  assert.equal((await api(b, "/calls/" + id)).data.state, "ended");
});
test("blocking revokes signaling access", async () => {
  const { a, b } = await match();
  const start = await api(a, "/calls", { peer: b.id, mode: "voice" });
  await db.query("INSERT INTO blocks(actor,target) VALUES($1,$2)", [
    b.id,
    a.id,
  ]);
  assert.equal((await api(a, "/calls/" + start.data.id)).status, 403);
  assert.equal(
    (await api(b, "/calls/" + start.data.id, { action: "accept" })).status,
    403,
  );
});
test("free accounts can call, discover incoming calls globally, and see private history", async () => {
  const { a, b } = await match();
  await db.query(
    "UPDATE users SET demo=false,email_verified_at=now(),onboarded_at=now(),adult_declared_at=now() WHERE id=ANY($1::uuid[])",
    [[a.id, b.id]],
  );
  const start = await api(a, "/calls", { peer: b.id, mode: "voice" });
  assert.equal(start.status, 201);
  assert.equal((await api(b, "/calls/incoming")).data.call.id, start.data.id);
  const accepted = await api(b, "/calls/" + start.data.id, {
    action: "accept",
  });
  assert.ok(accepted.data.deadline > Date.now());
  assert.ok(accepted.data.deadline <= Date.now() + 300000);
  await api(a, "/calls/" + start.data.id, { action: "end" });
  const history = (await api(b, "/calls/history")).data;
  assert.equal(history.items[0].status, "completed");
  assert.equal(history.items[0].direction, "incoming");
  assert.ok(history.remainingSeconds <= 300);
  const outsider = await user();
  assert.equal((await api(outsider, "/calls/history")).data.items.length, 0);
});

test("free allowance is shared across modes and enforced after expiry", async () => {
  const { a, b } = await match();
  await db.query(
    "INSERT INTO call_history(id,caller,callee,mode,status,created_at,accepted_at,ended_at) VALUES($1,$2,$3,'video','completed',now(),now()-interval '301 seconds',now())",
    [randomUUID(), a.id, b.id],
  );
  assert.equal((await api(a, "/calls/history")).data.remainingSeconds, 0);
  assert.equal(
    (await api(a, "/calls", { peer: b.id, mode: "voice" })).status,
    429,
  );
});

test("Plus and Premium callers have unlimited plan time", async () => {
  const { a, b } = await match();
  for (const [u, plan] of [
    [a, "plus"],
    [b, "premium"],
  ] as const) {
    await db.query(
      "INSERT INTO billing_customers(user_id,stripe_customer_id,mode) VALUES($1,$2,'test')",
      [u.id, "cus_" + u.id],
    );
    await db.query(
      "INSERT INTO billing_subscriptions(user_id,stripe_subscription_id,country,plan,period,currency,amount,status,paid_until) VALUES($1,$2,'NP',$3,'monthly','NPR',100,'active',now()+interval '1 day')",
      [u.id, "sub_" + u.id, plan],
    );
    assert.equal((await api(u, "/calls/history")).data.remainingSeconds, null);
  }
  const start = await api(a, "/calls", { peer: b.id, mode: "video" });
  const accepted = await api(b, "/calls/" + start.data.id, {
    action: "accept",
  });
  assert.equal(accepted.data.deadline, null);
  await api(b, "/calls/" + start.data.id, { action: "end" });
});
