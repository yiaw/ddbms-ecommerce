export const VIRTUAL_BUCKETS = 12;

export function hashKey(value) {
  const text = String(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function bucketFor(kind, id) {
  return hashKey(`${kind}:${id}`) % VIRTUAL_BUCKETS;
}

export function shardFor(kind, id, shardCount) {
  if (![1, 2, 3].includes(shardCount)) {
    throw new Error(`SHARD_COUNT harus 1, 2, atau 3; diterima ${shardCount}`);
  }
  return bucketFor(kind, id) % shardCount;
}

export function mergePage(pages, limit, offset) {
  return pages
    .flat()
    .sort((a, b) => Number(a.id) - Number(b.id))
    .slice(offset, offset + limit);
}

export function combineRevenue(parts) {
  const totalCents = parts.reduce((sum, part) => sum + Number(part.total_cents || 0), 0);
  const orderCount = parts.reduce((sum, part) => sum + Number(part.order_count || 0), 0);
  return {
    total_cents: totalCents,
    order_count: orderCount,
    average_cents: orderCount === 0 ? 0 : totalCents / orderCount,
  };
}
