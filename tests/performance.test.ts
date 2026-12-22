import { test } from "node:test";
import assert from "node:assert/strict";
import { deckDepth, notePortraitTime } from "../apps/mobile/src/lib/deckBudget";
import { mergeHead } from "../apps/mobile/src/lib/chatPage";
test("deck respects data savings, reduced motion and temporary network pressure", () => {
  assert.equal(deckDepth(false, false), 3);
  assert.equal(deckDepth(true, false), 1);
  assert.equal(deckDepth(false, false, { effectiveType: "slow-2g" }), 1);
  assert.equal(deckDepth(false, true), 2);
  notePortraitTime(2000);
  assert.equal(deckDepth(false, false), 2);
  assert.equal(deckDepth(false, false, undefined, Date.now() + 31000), 3);
});
test("chat applies authoritative order and refuses duplicates and missing rows", () => {
  const initial = [
    { id: "a", body: "1" },
    { id: "b", body: "2" },
  ];
  const replacement = { id: "b", body: "edited" };
  assert.deepEqual(mergeHead(initial, [replacement], ["b"]), [replacement]);
  assert.equal(mergeHead(initial, [], ["x"]), null);
  assert.equal(mergeHead(initial, [], ["a", "a"]), null);
  assert.deepEqual(mergeHead(initial, [], []), []);
});
