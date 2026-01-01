import test from 'node:test';
import assert from 'node:assert/strict';
import { threads } from '../src/measure.mjs';

test('杯垫两向用量', () => {
  assert.equal(threads(18, 6, 10), 120);
  assert.equal(threads(24, 5, 10), 134);
});

test('零缩水与无效尺寸', () => {
  assert.equal(threads(4.5, 3, 0), 14);
  for (const row of [[0, 4, 0], [2, -1, 0], [2, 5, 100], [2, 5, NaN]]) {
    assert.equal(threads(...row), null);
  }
});
