import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DiscoveryQueue,
  type SwipeDecision,
} from "../apps/mobile/src/lib/discoveryQueue";
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
const decision = (
  target: string,
  actor = "account-a",
): SwipeDecision<{ id: string }> => ({
  actor,
  person: { id: target },
  action: "like",
  clientId: "stable-" + actor + "-" + target,
});
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
test("rapid decisions are accepted immediately and written in order with bounded backpressure", async () => {
  const sent: string[] = [],
    receipts: string[] = [];
  const gates = [deferred<any>(), deferred<any>()];
  const q = new DiscoveryQueue<{ id: string }>(
    {
      send: (d) => {
        sent.push(d.person.id);
        return gates[sent.length - 1].promise;
      },
      changed: () => {},
      accepted: (d) => {
        receipts.push(d.person.id);
      },
      rejected: () => assert.fail("Unexpected rejection"),
      drained: () => {},
    },
    2,
  );
  assert.equal(q.enqueue(decision("one")), true);
  assert.equal(q.enqueue(decision("two")), true);
  assert.equal(q.enqueue(decision("three")), false);
  assert.deepEqual(sent, ["one"]);
  gates[0].resolve({ id: decision("one").clientId, matched: false });
  await tick();
  assert.deepEqual(sent, ["one", "two"]);
  gates[1].resolve({ id: decision("two").clientId, matched: false });
  await tick();
  assert.deepEqual(receipts, ["one", "two"]);
  assert.equal(q.state.count, 0);
});
test("uncertain network failures retry the identical idempotency key", async () => {
  const sent: string[] = [];
  let attempts = 0;
  const q = new DiscoveryQueue<{ id: string }>({
    send: async (d) => {
      sent.push(d.clientId);
      if (++attempts === 1) throw new Error("Offline");
      return { id: d.clientId, matched: true };
    },
    changed: () => {},
    accepted: () => {},
    rejected: () => assert.fail("Must retain uncertain decision"),
    drained: () => {},
  });
  q.enqueue(decision("one"));
  q.enqueue(decision("two"));
  await tick();
  assert.equal(q.state.count, 2);
  assert.equal(q.state.error, "Offline");
  assert.equal(q.enqueue(decision("three")), false);
  q.retry();
  await tick();
  assert.deepEqual(sent, [
    decision("one").clientId,
    decision("one").clientId,
    decision("two").clientId,
  ]);
  assert.equal(q.state.count, 0);
});
test("account switches discard queued work and ignore old replies", async () => {
  const old = deferred<any>(),
    sent: string[] = [],
    accepted: string[] = [];
  const q = new DiscoveryQueue<{ id: string }>({
    send: (d) => {
      sent.push(d.actor + ":" + d.person.id);
      return d.actor === "account-a"
        ? old.promise
        : Promise.resolve({ id: d.clientId, matched: false });
    },
    changed: () => {},
    accepted: (d) => {
      accepted.push(d.actor);
    },
    rejected: () => {},
    drained: () => {},
  });
  q.enqueue(decision("one"));
  q.enqueue(decision("two"));
  q.reset();
  q.enqueue(decision("new", "account-b"));
  old.resolve({ id: decision("one").clientId, matched: true });
  await tick();
  assert.deepEqual(sent, ["account-a:one", "account-b:new"]);
  assert.deepEqual(accepted, ["account-b"]);
  assert.equal(q.state.count, 0);
});
test("definitive quota rejection restores speculative cards and stops later requests", async () => {
  const gate = deferred<any>(),
    rejected: string[] = [];
  let requests = 0;
  const q = new DiscoveryQueue<{ id: string }>({
    send: () => {
      requests++;
      return gate.promise;
    },
    changed: () => {},
    accepted: () => assert.fail("No acceptance"),
    rejected: (items) => rejected.push(...items.map((d) => d.person.id)),
    drained: () => {},
  });
  q.enqueue(decision("one"));
  q.enqueue(decision("two"));
  gate.reject(Object.assign(new Error("Daily limit"), { status: 403 }));
  await tick();
  assert.deepEqual(rejected, ["one", "two"]);
  assert.equal(requests, 1);
  assert.equal(q.state.count, 0);
});
test("unavailable profiles restore speculative choices for authoritative reconciliation", async () => {
  for (const status of [404, 409, 410]) {
    let rejected = 0;
    const q = new DiscoveryQueue({
      send: async () => {
        throw Object.assign(new Error("Unavailable"), { status });
      },
      changed: () => {},
      accepted: () => assert.fail("No fabricated match"),
      rejected: () => {
        rejected++;
      },
      drained: () => {},
    });
    q.enqueue(decision("one"));
    await tick();
    assert.equal(rejected, 1);
    assert.equal(q.state.count, 0);
  }
});
test("missing or mismatched receipts cannot fabricate a confirmed match", async () => {
  for (const receipt of [
    { matched: true },
    { id: "another-action", matched: true },
  ]) {
    const q = new DiscoveryQueue({
      send: async () => receipt as any,
      changed: () => {},
      accepted: () => assert.fail("Receipt must match"),
      rejected: () => {},
      drained: () => {},
    });
    q.enqueue(decision("one"));
    await tick();
    assert.ok(q.state.error);
    assert.equal(q.state.count, 1);
  }
});
test("rate limits respect Retry-After before retrying", async () => {
  let sent = 0;
  const q = new DiscoveryQueue({
    send: async () => {
      sent++;
      throw Object.assign(new Error("Slow down"), {
        status: 429,
        retryAfter: 60,
      });
    },
    changed: () => {},
    accepted: () => {},
    rejected: () => assert.fail("429 is retryable"),
    drained: () => {},
  });
  q.enqueue(decision("one"));
  await tick();
  assert.ok(q.state.retryAt > Date.now());
  q.retry();
  await tick();
  assert.equal(sent, 1);
  q.reset();
  assert.deepEqual(q.state, { count: 0, error: "", retryAt: 0 });
});
test("server errors preserve the backlog until an explicit retry", async () => {
  let sent = 0;
  const q = new DiscoveryQueue({
    send: async () => {
      sent++;
      throw Object.assign(new Error("Unavailable"), { status: 503 });
    },
    changed: () => {},
    accepted: () => {},
    rejected: () => assert.fail("503 is retryable"),
    drained: () => {},
  });
  q.enqueue(decision("one"));
  await tick();
  await tick();
  assert.equal(sent, 1);
  assert.equal(q.state.count, 1);
});
