import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dropIsolatedDatabase } from "./database-cleanup";
const base =
  process.env.TEST_DATABASE_URL ||
  "postgres://sangai:local-beta-only@localhost:15432/sangai";
const name = "sangai_demo_world_" + randomUUID().replaceAll("-", "");
const url = new URL(base);
url.pathname = "/" + name;
const admin = new Pool({ connectionString: base });
const fixture = new Pool({ connectionString: url.toString() });
const normal = randomUUID();
let db: typeof import("../src/db"),
  world: typeof import("../src/demoWorld"),
  catalog: typeof import("../src/demoPersonas"),
  storage: string,
  preserved: string;
before(async () => {
  assert.match(name, /^sangai_demo_world_[a-f0-9]{32}$/);
  await admin.query(`CREATE DATABASE ${name}`);
  storage = await mkdtemp(join(tmpdir(), "sangai-portrait-owned-"));
  Object.assign(process.env, {
    DATABASE_URL: url.toString(),
    UPLOAD_DIR: storage,
    DEMO_MODE: "true",
    ENABLE_DEMO: "true",
    DEMO_CATALOG: "portraits",
    ENABLE_PUSH: "false",
  });
  db = await import("../src/db");
  await db.migrate();
  catalog = await import("../src/demoPersonas");
  world = await import("../src/demoWorld");
  await fixture.query(
    "INSERT INTO users(id,email,password_hash,name,birth_date,city,demo) VALUES($1,$2,'never-login','Preserve normal account','1995-01-01','Kathmandu',false)",
    [normal, normal + "@example.test"],
  );
  for (const index of [1, 2, 4, 5, 25, 27]) {
    const p = catalog.demoPersonas[index - 1];
    await fixture.query(
      "INSERT INTO users(id,email,password_hash,name,birth_date,city,demo,preferences) VALUES($1,$2,'never-login',$3,$4,$5,true,$6)",
      [
        p.id,
        "demo" + index + "@sangai.invalid",
        p.profile.name + " edited",
        p.birthDate,
        p.profile.city,
        p.profile.preferences,
      ],
    );
  }
  await fixture.query(
    "INSERT INTO demo_world_metadata(singleton,version,generation,reset_at,manifest) VALUES(true,1,'existing-preserve',now(),'{}')",
  );
  await fixture.query(
    "INSERT INTO messages(id,sender,recipient,body,client_id) VALUES($1,$2,$3,'Preserve this demo conversation',$4)",
    [randomUUID(), catalog.id(1), catalog.id(2), randomUUID()],
  );
  preserved = JSON.stringify(
    (
      await fixture.query(
        "SELECT * FROM users WHERE id=ANY($1::uuid[]) ORDER BY id",
        [[normal, ...[1, 2, 4, 5, 25, 27].map(catalog.id)]],
      )
    ).rows,
  );
});
after(async () => {
  if (db) await db.pool.end();
  await fixture.end();
  await dropIsolatedDatabase(admin, name);
  await admin.end();
  if (storage) {
    assert.ok(storage.startsWith(tmpdir()));
    await rm(storage, { recursive: true, force: true });
  }
});
test("the six-profile upgrade adds thirty without rewriting existing accounts or activity", async () => {
  const result = await world.initializeDemoWorld();
  assert.deepEqual(result, { initialized: true, added: 30 });
  assert.equal(
    (await fixture.query("SELECT count(*)::int AS n FROM users WHERE demo"))
      .rows[0].n,
    36,
  );
  const after = JSON.stringify(
    (
      await fixture.query(
        "SELECT * FROM users WHERE id=ANY($1::uuid[]) ORDER BY id",
        [[normal, ...[1, 2, 4, 5, 25, 27].map(catalog.id)]],
      )
    ).rows,
  );
  assert.equal(after, preserved);
  assert.equal(
    (await fixture.query("SELECT body FROM messages")).rows[0].body,
    "Preserve this demo conversation",
  );
});
test("expanded selectors paginate twelve profiles per group without duplicates", async () => {
  assert.deepEqual(world.demoConfig().groups, {
    men: 12,
    women: 12,
    lgbtq: 12,
  });
  const all = new Set<string>();
  for (const group of ["men", "women", "lgbtq"]) {
    let cursor: string | undefined;
    const ids = [];
    do {
      const page = await world.demoUsersPage({
        group,
        limit: 5,
        ...(cursor ? { cursor } : {}),
      });
      ids.push(...page.items.map((p: any) => p.id));
      cursor = page.nextCursor || undefined;
    } while (cursor);
    assert.equal(ids.length, 12);
    assert.equal(new Set(ids).size, 12);
    for (const id of ids) all.add(id);
  }
  assert.equal(all.size, 36);
  assert.ok(!all.has(normal));
});
test("restarting is idempotent and refuses a synthetic UUID occupied by an ordinary account", async () => {
  assert.deepEqual(await world.initializeDemoWorld(), {
    initialized: false,
    added: 0,
  });
  await fixture.query("UPDATE users SET demo=false WHERE id=$1", [
    catalog.id(31),
  ]);
  await assert.rejects(world.initializeDemoWorld(), /normal account/);
  assert.equal(
    (
      await fixture.query("SELECT demo FROM users WHERE id=$1", [
        catalog.id(31),
      ])
    ).rows[0].demo,
    false,
  );
  await fixture.query("UPDATE users SET demo=true WHERE id=$1", [
    catalog.id(31),
  ]);
});
test("the expanded demo reset retains ordinary accounts and restores all thirty-six fictional profiles", async () => {
  const result = await world.resetDemoWorld(catalog.id(1));
  assert.equal(result.counts.users, 36);
  assert.equal(
    (await fixture.query("SELECT name FROM users WHERE id=$1", [normal]))
      .rows[0].name,
    "Preserve normal account",
  );
});
