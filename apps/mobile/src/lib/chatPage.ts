// The server owns the complete order. Never append a delta to a different
// page, and never retain an entry missing from the current authorization set.
export function mergeHead<T extends { id: string }>(
  previous: T[],
  incoming: T[],
  order: string[],
) {
  const byId = new Map(
    [...previous, ...incoming].map((item) => [item.id, item]),
  );
  if (
    order.length > 50 ||
    new Set(order).size !== order.length ||
    order.some((id) => !byId.has(id))
  )
    return null;
  return order.map((id) => byId.get(id)!);
}
