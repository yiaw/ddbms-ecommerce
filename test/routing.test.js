import test from 'node:test';
import assert from 'node:assert/strict';
import { bucketFor, combineRevenue, mergePage, shardFor } from '../src/routing.js';

test('bucket stabil dan dalam rentang 12', () => {
  assert.equal(bucketFor('customer', 7), bucketFor('customer', 7));
  assert.ok(bucketFor('customer', 7) >= 0);
  assert.ok(bucketFor('customer', 7) < 12);
});

test('konfigurasi 1 shard semua ke shard 0', () => {
  for (let id = 1; id <= 100; id += 1) assert.equal(shardFor('customer', id, 1), 0);
});

test('konfigurasi 3 shard menyebar data', () => {
  const counts = [0, 0, 0];
  for (let id = 1; id <= 3000; id += 1) counts[shardFor('customer', id, 3)] += 1;
  assert.ok(counts.every((count) => count > 700), JSON.stringify(counts));
});

test('merge pagination lintas shard benar', () => {
  const page = mergePage([[{ id: 1 }, { id: 4 }], [{ id: 2 }, { id: 3 }]], 2, 1);
  assert.deepEqual(page.map((row) => row.id), [2, 3]);
});

test('average revenue bukan average-of-averages', () => {
  const result = combineRevenue([
    { total_cents: 100, order_count: 1 },
    { total_cents: 300, order_count: 3 },
  ]);
  assert.equal(result.total_cents, 400);
  assert.equal(result.order_count, 4);
  assert.equal(result.average_cents, 100);
});
