const test = require('node:test');
const assert = require('node:assert/strict');
const { level, meter } = require('../src/main/pad-readback');

test('each XInput code round-trips exactly on both axes at 8–12 bits', () => {
  for (let bits = 8; bits <= 12; bits++) {
    const half = 2 ** (bits - 1);
    for (const y of [false, true]) {
      let found = 0;
      for (let raw = -32768; raw <= 32767; raw++) {
        const n = level(raw, bits, y);
        if (n === null) continue;
        assert.equal(n, y ? 2 * half - 1 - found : found);
        found++;
      }
      assert.equal(found, 2 * half);
      assert.equal(level(0, bits, y), half);
    }
  }
  assert.equal(level(1, 8, false), null);
  assert.equal(level(-256, 8, false), 127);
  assert.equal(level(256, 8, true), 127);
});
test('counts distinct observed levels per axis, no interpolation or stale samples', () => {
  const m = meter([8, 9], 7);
  assert.equal(m.snapshot(10), null);
  for (const line of [
    '0 0 7 0 0 0 0',
    '0 4 7 0 0 0 0',
    '0 1 6 0 0 0 0',
    '0 1 7 1 0 0 0',
    '0 1 7 0 0 0',
    '0 1 7 0 0 0 32768',
    '0 1 7 0 0 NaN 0',
  ])
    m.read(line, 10);
  assert.equal(m.snapshot(10), null);
  m.read('0 1 7 0 0 0 0', 11);
  m.read('0 1 7 32767 0 -32768 -32768', 12);
  m.read('0 1 7 32767 0 -32768 -32768', 13);
  const a = m.snapshot(15);
  assert.deepEqual(a.levels, [255, 128, 0, 511]);
  assert.deepEqual(a.counts, [2, 1, 2, 2]);
  assert.equal(a.marks[0][128], 1);
  assert.equal(a.marks[0][129], 0);
  assert.equal(a.marks[0][255], 1);
  assert.equal(m.snapshot(1013), null);
});
test('reset ignores queued packets, native mode keeps signed values without inventing levels', () => {
  const m = meter([0, 8], 2);
  m.read('0 1 1 0 0 0 0', 10);
  m.read('0 1 2 -321 135 0 32767', 20);
  assert.deepEqual(m.snapshot(30).levels, [-321, 135, 128, 0]);
  assert.deepEqual(m.snapshot(30).counts, [null, null, 1, 1]);
});
