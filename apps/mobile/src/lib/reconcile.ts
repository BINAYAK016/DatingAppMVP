// Fresh server snapshots remain authoritative, including removals and order.
// Retain unchanged JSON subtrees so idle refreshes don't invalidate the deck,
// list rows or media. Neither account data nor previous snapshots are cached.
export function reconcile<T>(previous: T, incoming: T): T {
  if (Object.is(previous, incoming)) return previous;
  if (
    !previous ||
    !incoming ||
    typeof previous !== "object" ||
    typeof incoming !== "object" ||
    Array.isArray(previous) !== Array.isArray(incoming)
  )
    return incoming;
  const keys = Object.keys(incoming) as (keyof T)[];
  let same = keys.length === Object.keys(previous).length;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(previous, key)) {
      same = false;
      continue;
    }
    const next = reconcile(previous[key], incoming[key]);
    if (next !== previous[key]) same = false;
    if (next !== incoming[key]) incoming[key] = next;
  }
  return same ? previous : incoming;
}
