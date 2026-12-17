import assert from "node:assert/strict";
import { test } from "node:test";
import { reconcile } from "../apps/mobile/src/lib/reconcile";

test("an unchanged snapshot can reuse the rendered tree", () => {
  const prev = {
    me: { id: "a" },
    discover: [{ id: "b", interests: ["books"] }],
    feed: [],
  };
  assert.equal(reconcile(prev, structuredClone(prev)), prev);
});

test("new authorization results remove stale fields, users and posts without rebuilding the deck", () => {
  const prev = {
    me: { id: "a" },
    discover: [{ id: "b" }],
    matches: [{ id: "c" }, { id: "d" }],
    feed: [
      { id: "e", likes: 2 },
      { id: "f", likes: 3 },
    ],
  };
  const current = {
    me: { id: "a" },
    discover: [{ id: "b" }],
    matches: [{ id: "d" }],
    feed: [{ id: "e" }],
  };
  const original = structuredClone(current);
  const next = reconcile(prev, current);
  assert.deepEqual(next, original);
  assert.equal(next.discover, prev.discover);
  assert.notEqual(next.feed, prev.feed);
  assert.equal(prev.feed[0].likes, 2);
});
