import { legacyDemoFixture } from "./legacy-demo-fixture";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, ChildProcess } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { Pool } from "pg";
import sharp from "sharp";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { dropIsolatedDatabase } from "./database-cleanup";

const base =
  process.env.TEST_DATABASE_URL ||
  "postgres://sangai:local-beta-only@localhost:15432/sangai";
const admin = new Pool({ connectionString: base });
const dbName = "sangai_test_" + randomUUID().replaceAll("-", "");
const url = new URL(base);
url.pathname = "/" + dbName;
const db = new Pool({ connectionString: url.toString() });
let server: ChildProcess;
let uploads: string;
let logs = "";
const port = Number(process.env.TEST_SAFETY_MOMENT_PORT || 4128);
const api = `http://127.0.0.1:${port}/v1`;
const ids = [
  "10000000-0000-4000-8000-000000000001",
  "10000000-0000-4000-8000-000000000002",
  "10000000-0000-4000-8000-000000000003",
  "10000000-0000-4000-8000-000000000004",
  "10000000-0000-4000-8000-000000000005",
];
const tokens: string[] = [];
async function call(
  path: string,
  who: number | undefined = 0,
  body?: unknown,
  method?: string,
) {
  const response = await fetch(api + path, {
    method: method || (body === undefined ? "GET" : "POST"),
    headers: {
      "Content-Type": "application/json",
      ...(who === undefined ? {} : { Authorization: "Bearer " + tokens[who] }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  return { status: response.status, data };
}
async function image(who = 0) {
  const content = await sharp({
    create: { width: 32, height: 32, channels: 3, background: "#b9cb8d" },
  })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append(
    "file",
    new Blob([new Uint8Array(content)], { type: "image/png" }),
    "test.png",
  );
  const response = await fetch(api + "/media", {
    method: "POST",
    headers: { Authorization: "Bearer " + tokens[who] },
    body: form,
  });
  assert.equal(response.status, 201);
  return (await response.json()).id as string;
}
before(async () => {
  await admin.query(`CREATE DATABASE ${dbName}`);
  uploads = await mkdtemp(join(tmpdir(), "sangai-test-"));
  server = spawn(process.execPath, ["dist/main.js"], {
    cwd: resolve("."),
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: url.toString(),
      ENABLE_DEMO: "true",
      DEMO_MODE: "true",
      // This validation/privacy suite intentionally exceeds ten post attempts
      // per minute. Dedicated security tests exercise limiter boundaries; keep
      // the application's default quota unchanged and raise only this child.
      RATE_POST_PER_MINUTE: "100",
      ENABLE_FACE_COMPARE: "false",
      ADMIN_KEY: "test-admin-private-key",
      UPLOAD_DIR: uploads,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.on("error", (e) => (logs += String(e)));
  server.on("exit", (code) => (logs += " exit=" + code));
  server.stdout?.on("data", (d) => (logs += d));
  server.stderr?.on("data", (d) => (logs += d));
  let ready = false;
  for (let i = 0; i < 250; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(ready, logs);
  await legacyDemoFixture(db, api, dbName);
  for (const id of ids) {
    const result = await call("/auth/demo", undefined, { id });
    assert.equal(result.status, 201);
    tokens.push(result.data.token);
  }
});
after(async () => {
  server?.kill();
  await new Promise((r) => setTimeout(r, 500));
  await db.end();
  await dropIsolatedDatabase(admin, dbName);
  await admin.end();
  if (uploads) {
    assert.equal(dirname(resolve(uploads)), resolve(tmpdir()));
    assert.ok(basename(uploads).startsWith("sangai-test-"));
    await rm(uploads, { recursive: true, force: true });
  }
});

async function operator(path: string, body?: unknown) {
  const r = await fetch(api + "/admin/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "x-admin-key": "test-admin-private-key",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json() };
}
async function submit(postId?: string, consent = true) {
  const blob = await sharp({
    create: { width: 480, height: 640, channels: 3, background: "#ccaa99" },
  })
    .jpeg()
    .toBuffer();
  const form = new FormData();
  form.append(
    "file",
    new Blob([new Uint8Array(blob)], { type: "image/jpeg" }),
    "selfie.jpg",
  );
  if (consent) form.append("consent", "true");
  if (postId) form.append("postId", postId);
  const r = await fetch(api + "/selfie", {
    method: "POST",
    headers: { Authorization: "Bearer " + tokens[0] },
    body: form,
  });
  return { status: r.status, data: await r.json() };
}
test("matched Moments hide likes and keep comments between poster and commenter", async () => {
  // Make third fixture a match of both participants for this test.
  for (const [a, b] of [
    [ids[0], ids[2]],
    [ids[1], ids[2]],
  ])
    await db.query(
      "INSERT INTO connections(a,b,sender,state) VALUES(LEAST($1::uuid,$2::uuid),GREATEST($1::uuid,$2::uuid),$1,'matched') ON CONFLICT(a,b) DO UPDATE SET state='matched'",
      [a, b],
    );
  const post = (
    await call("/posts", 0, {
      body: "Private conversation",
      mediaIds: [await image()],
      promptAnswer: "My day in one photo",
    })
  ).data.id;
  await call("/posts/" + post + "/react", 1, {});
  await call("/posts/" + post + "/comments", 1, { body: "Private comment" });
  assert.equal((await call("/posts/" + post, 0)).data.likes, 1);
  const third = (await call("/posts/" + post, 2)).data;
  assert.equal(third.likes, null);
  assert.equal(third.comments.length, 0);
  assert.equal((await call("/posts/" + post, 1)).data.comments.length, 1);
  const c = (await call("/posts/" + post, 0)).data.comments[0];
  await call("/posts/" + post + "/comments", 0, {
    body: "A private poster reply",
    parentId: c.id,
  });
  const ownReply = (await call("/posts/" + post, 1)).data.comments.find(
    (x: any) => x.body === "A private poster reply",
  );
  assert.ok(ownReply);
  assert.ok(!("private_with" in ownReply));
  await call("/posts/" + post + "/comments", 1, {
    body: "Thanks for replying",
    parentId: ownReply.id,
  });
  assert.equal((await call("/posts/" + post, 1)).data.comments.length, 3);
  assert.equal((await call("/posts/" + post, 2)).data.comments.length, 0);

  assert.equal(
    (await call("/comments/" + c.id + "/visibility", 1, { public: true }))
      .status,
    404,
  );
  await call("/comments/" + c.id + "/visibility", 0, { public: true });
  assert.equal((await call("/posts/" + post, 2)).data.comments.length, 1);
  assert.equal((await call("/posts/" + post, 3)).status, 404);
  const retry = randomUUID(),
    body = { body: "Coffee after this?", clientId: retry };
  const sent = await call("/posts/" + post + "/reply", 1, body);
  assert.equal(sent.status, 201);
  assert.equal(
    (await call("/posts/" + post + "/reply", 1, body)).data.id,
    sent.data.id,
  );
  assert.equal((await call("/posts/" + post + "/reply", 3, body)).status, 404);
});
test("nearby needs consent, expires and only matches can retrieve it", async () => {
  const post = (
    await call("/posts", 0, {
      body: "A nearby moment",
      nearbyArea: "Kathmandu",
      locationConfirmed: true,
    })
  ).data.id;
  assert.ok(post);
  assert.equal(
    (await call("/posts", 0, { body: "No consent", nearbyArea: "Kathmandu" }))
      .status,
    400,
  );
  assert.equal(
    (await call("/nearby", 1, { enabled: true, area: "Kathmandu" })).status,
    400,
  );
  await call("/nearby", 1, {
    enabled: true,
    area: "Kathmandu",
    confirmed: true,
  });
  const presence = (await call("/nearby?scope=presence", 1)).data;
  assert.equal(presence.mine.area, "Kathmandu");
  assert.equal("posts" in presence, false);
  assert.equal((await call("/nearby?peer=" + ids[0], 1)).data.nearby, true);
  assert.equal((await call("/nearby?peer=" + ids[0], 3)).status, 403);
  assert.ok(
    (await call("/nearby", 1)).data.posts.some((p: any) => p.id === post),
  );
  assert.ok(
    !(await call("/nearby", 3)).data.posts.some((p: any) => p.id === post),
  );
  await db.query(
    "UPDATE posts SET nearby_until=now()-interval '1 second' WHERE id=$1",
    [post],
  );
  assert.equal((await call("/posts/" + post, 1)).data.nearby_area, null);
  await call("/nearby", 0, { enabled: false });
  assert.equal((await call("/nearby?peer=" + ids[0], 1)).data.nearby, false);
});
test("selfie consent, private evidence, human decision and withdrawal govern exact-photo badges", async () => {
  const media = await image();
  const post = (
    await call("/posts", 0, { body: "Photo safety", mediaIds: [media] })
  ).data.id;
  assert.equal((await submit(post, false)).status, 400);
  const submitted = await submit(post);
  assert.equal(submitted.status, 201);
  const id = submitted.data.id;
  assert.equal(submitted.data.state, "pending");
  assert.equal((await call("/posts/" + post, 1)).data.real_photo, false);
  assert.equal((await call("/media/" + id, 1)).status, 404);
  assert.equal((await call("/admin/verifications", 1)).status, 401);
  const path = "/admin/verifications/" + id + "/evidence/selfie";
  assert.equal((await call(path, 1)).status, 401);
  const evidence = await fetch(api + path, {
    headers: { "x-admin-key": "test-admin-private-key" },
  });
  assert.equal(evidence.status, 200);
  assert.equal(evidence.headers.get("cache-control"), "private, no-store");
  assert.equal(
    (
      await operator("verifications/" + id, {
        state: "approved",
        reason: "Clear matching portrait",
        comparedAll: false,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await operator("verifications/" + id, {
        state: "approved",
        reason: "Clear matching portrait",
        comparedAll: true,
      })
    ).status,
    201,
  );
  assert.equal((await call("/posts/" + post, 1)).data.real_photo, true);
  await operator("verifications/" + id, {
    state: "rejected",
    reason: "Comparison did not pass",
  });
  assert.equal((await call("/posts/" + post, 1)).data.real_photo, false);
  assert.equal((await call("/selfie/" + id + "/review", 1, {})).status, 400);
  assert.equal((await call("/selfie/" + id + "/review", 0, {})).status, 201);
  assert.equal((await call("/posts/" + post, 1)).data.real_photo, false);
  await call("/selfie/" + id, 0, {}, "DELETE");
  assert.equal(
    (
      await fetch(api + path, {
        headers: { "x-admin-key": "test-admin-private-key" },
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await db.query(
        "SELECT selfie_path,reference_paths FROM selfie_reviews WHERE id=$1",
        [id],
      )
    ).rows[0].selfie_path,
    null,
  );
  const overview = await operator("overview");
  assert.equal(overview.status, 200);
  assert.ok(overview.data.users.demo > 0);
});
test("weekly recaps are idempotent, private by default and follow current match access", async () => {
  const p = (
    await call("/posts", 0, {
      body: "Last week's photo",
      mediaIds: [await image()],
    })
  ).data.id;
  await db.query(
    "UPDATE posts SET created_at=(date_trunc('week',now() AT TIME ZONE 'UTC')-interval '3 days') AT TIME ZONE 'UTC' WHERE id=$1",
    [p],
  );
  const { buildRecaps } = await import("../src/moment-extras");
  // The imported module's pool uses the parent test database, so exercise the same function with a temporary pool query proxy.
  const mod = await import("../src/db");
  const original = mod.pool.connect.bind(mod.pool);
  mod.pool.connect = (() => db.connect()) as any;
  try {
    await buildRecaps();
    await buildRecaps();
  } finally {
    mod.pool.connect = original;
    await mod.pool.end();
  }
  const list = (await call("/recaps", 0)).data;
  const recap = list.find((r: any) => r.moments.some((x: any) => x.id === p));
  assert.ok(recap);
  assert.equal(recap.shared, false);
  const summary = (await call("/recaps?scope=summary", 0)).data;
  assert.equal(summary.length, 1);
  assert.equal(summary[0].count, list[0].moments.length);
  assert.equal("moments" in summary[0], false);
  assert.equal(
    (await call("/recaps?scope=summary&owner=" + ids[0], 3)).status,
    403,
  );
  assert.ok(
    !(await call("/recaps?owner=" + ids[0], 1)).data.some(
      (r: any) => r.id === recap.id,
    ),
  );
  await call("/recaps/" + recap.id, 0, { shared: true });
  assert.ok(
    (await call("/recaps?owner=" + ids[0], 1)).data.some(
      (r: any) => r.id === recap.id,
    ),
  );
  assert.equal((await call("/recaps?owner=" + ids[0], 3)).status, 403);
  await call("/recaps/" + recap.id, 0, { deleted: true });
  assert.ok(
    !(await call("/recaps", 0)).data.some((r: any) => r.id === recap.id),
  );
  assert.equal((await call("/posts/" + p, 0)).status, 200);
});
test("Rekognition requests require one face and every comparison to pass", async () => {
  const { comparePhotos } = await import("../src/photo-verification");

  const old = {
    enabled: process.env.ENABLE_FACE_COMPARE,
    region: process.env.AWS_REGION,
    key: process.env.AWS_ACCESS_KEY_ID,
    secret: process.env.AWS_SECRET_ACCESS_KEY,
  };
  Object.assign(process.env, {
    ENABLE_FACE_COMPARE: "true",
    AWS_REGION: "ap-southeast-2",
    AWS_ACCESS_KEY_ID: "synthetic-test-key",
    AWS_SECRET_ACCESS_KEY: "synthetic-test-secret",
  });
  let score = 99,
    faces = 1;
  const invoke = (async (operation: any, data: any) => {
    assert.ok(data.Image?.Bytes || data.SourceImage?.Bytes);
    if (operation === "CompareFaces")
      assert.equal(data.SimilarityThreshold, 98);
    return operation === "DetectFaces"
      ? {
          FaceDetails: Array.from({ length: faces }, () => ({
            Confidence: 99.9,
          })),
        }
      : { FaceMatches: [{ Similarity: score }] };
  }) as any;
  try {
    const content = new Uint8Array([1, 2, 3]);
    assert.equal(
      (await comparePhotos(content, [content, content], invoke))?.passed,
      true,
    );
    score = 70;
    assert.equal(
      (await comparePhotos(content, [content], invoke))?.passed,
      false,
    );
    faces = 2;
    score = 99;
    assert.equal(
      (await comparePhotos(content, [content], invoke))?.passed,
      false,
    );
    await assert.rejects(() =>
      comparePhotos(content, [content], async () => {
        throw Error("provider unavailable");
      }),
    );
  } finally {
    const names = [
      "ENABLE_FACE_COMPARE",
      "AWS_REGION",
      "AWS_ACCESS_KEY_ID",
      "AWS_SECRET_ACCESS_KEY",
    ];
    [old.enabled, old.region, old.key, old.secret].forEach((value, i) => {
      if (value === undefined) delete process.env[names[i]];
      else process.env[names[i]] = value;
    });
  }
});
