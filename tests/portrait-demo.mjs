// Run against a freshly seeded isolated local QA catalog, never the public beta.
import { strict as assert } from "node:assert";
const origin = new URL(
  process.env.SANGAI_TEST_API_URL || "http://127.0.0.1:4511",
);
assert.equal(origin.hostname, "127.0.0.1");
assert.equal(origin.protocol, "http:");
async function call(path, token, body, expected, method) {
  const response = await fetch(new URL("/v1/" + path, origin), {
    redirect: "error",
    method: method ?? (body ? "POST" : "GET"),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (expected) {
    assert.equal(response.status, expected);
    return;
  }
  assert.ok(response.ok, path + " HTTP " + response.status);
  return response.json();
}
const cfg = await call("demo/config");
assert.equal(cfg.enabled, true);
assert.deepEqual(cfg.groups, { men: 2, women: 2, lgbtq: 2 });
const { items, nextCursor } = await call("demo/users?limit=10");
assert.equal(nextCursor, null);
assert.equal(new Set(items.map((p) => p.id)).size, 6);
const groups = {
  men: ["Aarav", "Rohan"],
  women: ["Anaya", "Nisha"],
  lgbtq: ["Sora", "Tavi"],
};
for (const [group, names] of Object.entries(groups)) {
  const page = await call("demo/users?group=" + group);
  assert.deepEqual(
    page.items.map((p) => p.name),
    names,
  );
  assert.equal(page.nextCursor, null);
}
await call(
  "auth/demo",
  null,
  { id: "10000000-0000-4000-8000-000000000003" },
  403,
);
const pairs = new Map();
for (const p of items) {
  assert.ok(p.demo && p.age >= 18);
  const { token } = await call("auth/demo", null, { id: p.id });
  const state = await call("state", token);
  assert.equal(state.me.id, p.id);
  assert.equal(state.matches.length, 1);
  assert.ok(state.discover.length > 0);
  pairs.set(p.id, state.matches[0].id);
  for (const person of [
    ...state.discover,
    ...state.matches,
    ...state.stories.map((s) => s.author),
    ...state.feed.map((post) => post.author),
  ]) {
    assert.ok(person.demo && items.some((u) => u.id === person.id));
  }
  await call("logout", token, {});
}
for (const [a, b] of pairs) assert.equal(pairs.get(b), a);
console.log(
  "PASS: six distinct adult demo logins, three reciprocal matches, eligible discovery, scoped feed and stories, retired login rejected.",
);

const [a, b] = pairs.entries().next().value;
const other = items.find((m) => m.id !== a && m.id !== b).id;
const { token: first } = await call("auth/demo", null, { id: a });
const { token: second } = await call("auth/demo", null, { id: b });
const firstState = await call("state", first),
  secondState = await call("state", second);
const prefs = (token, value) => call("settings", token, value, null, "PATCH");
const saved = (state) => ({
  typing_visible: state.me.typing_visible,
  read_receipts: state.me.read_receipts,
});
try {
  await prefs(first, { read_receipts: true, typing_visible: true });
  await prefs(second, { read_receipts: false, typing_visible: false });
  const thread = await call("chat/" + b, first);
  assert.equal(thread.receipts, false);
  assert.ok(
    thread.timeline
      .filter((m) => m.type === "message")
      .every((m) => !("read_at" in m)),
  );
  const wait = call("chat/" + b + "/updates?cursor=" + thread.cursor, first);
  const sent = await call("chat/" + a, second, {
    body: "A test hello",
    clientId: crypto.randomUUID(),
  });
  assert.equal((await wait).changed, true);
  const response = await call("chat/" + b, first, {
    body: "A test reply",
    replyTo: sent.id,
    clientId: crypto.randomUUID(),
  });
  const react = (token, to, id, expected) =>
    call(
      "chat/" + to + "/reaction",
      token,
      { id, reaction: "heart" },
      expected,
      "PATCH",
    );
  await react(first, b, sent.id);
  await react(second, a, sent.id, 404);
  await call("chat/" + other, first, undefined, 403);
  await prefs(second, { read_receipts: true, typing_visible: true });
  await call("chat/" + a + "/typing", second, {});
  const messages = await call("chat/" + b, first);
  assert.equal(messages.receipts, true);
  assert.equal(messages.typing, true);
  assert.equal(
    messages.timeline.find((m) => m.id === sent.id).recipient_reaction,
    "heart",
  );
  assert.equal(
    messages.timeline.find((m) => m.id === response.id).reply_body,
    "A test hello",
  );
  await call(
    "profile/gallery",
    first,
    { ids: [crypto.randomUUID()] },
    400,
    "PATCH",
  );
  console.log(
    "PASS: private receipts, live message wakeup, replies, reaction ownership, match isolation, typing consent and invalid gallery rejection.",
  );
} finally {
  await prefs(first, saved(firstState));
  await prefs(second, saved(secondState));
  await call("logout", first, {});
  await call("logout", second, {});
}
