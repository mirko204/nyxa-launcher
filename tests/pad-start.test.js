const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { EventEmitter } = require('node:events');
const createPad = require('../src/main/pad');

function rig(stickExclusive = false) {
  let proc;
  const pad = createPad({
    data: { settings: { stickBits: 8, stickExclusive } },
    native: 'native',
    game: () => null,
    notify() {},
    launch: () => {
      proc = new EventEmitter();
      proc.stdin = new PassThrough();
      proc.stdout = new PassThrough();
      return proc;
    },
  });
  return {
    pad,
    start() {
      assert.ok(pad.run({ action: 'start' }).pending);
      return proc;
    },
  };
}

test('pad activation reports distinct causes and preserves them until retry', () => {
  const { pad, start } = rig();
  for (const [code, reason] of [
    [2, 'input'],
    [6, 'multiple'],
    [3, 'driver'],
    [4, 'target'],
    [5, 'verify'],
    [7, 'disconnect'],
    [0, 'pipe'],
    [0xc0000135, 'module'],
  ]) {
    const p = start();
    p.emit('close', code);
    const st = pad.run();
    assert.equal(st.reason, reason);
    assert.ok(st.error && st.hint);
    assert.equal(st.active, false);
    assert.equal(st.levels, undefined);
    assert.deepEqual(pad.run(), st);
    p.emit('close', code);
  }
});
test('controller selection does not masquerade as a verified read and retry ignores old child', () => {
  const { pad, start } = rig();
  const old = start();
  old.stdout.write('phase choose\n');
  assert.match(pad.run().phase, /A /);
  pad.run({ action: 'stop' });
  const p = start();
  old.emit('close', 6);
  old.stdout.write('0 1 1 0 0 0 0\n');
  p.stdout.write('phase verify\n');
  assert.ok(pad.run().pending);
  assert.equal(pad.run().levels, undefined);
  p.stdout.write('2 3 2 0 0 0 0\n');
  assert.deepEqual(pad.run().levels, [128, 128, 128, 128]);
  assert.equal(pad.run().source, 2);
  pad.stop();
  p.emit('close', 0);
  assert.deepEqual(pad.run(), { active: false });
});

test('single pad mode waits for independent verification and restores before restarting', async () => {
  const { pad, start } = rig(true);
  const p = start();
  p.stdout.write('0 1 1 0 0 0 0\n');
  assert.equal(pad.run().active, undefined);
  p.stdout.write('exclusive\n0 1 1 0 0 0 0\n');
  assert.equal(pad.run().exclusive, true);
  pad.run({ action: 'clear' });
  p.stdout.write('0 1 2 0 0 0 0\n');
  assert.equal(pad.run().exclusive, true);
  const restored = pad.stop();
  assert.ok(pad.run({ action: 'start' }).closing);
  p.emit('close', 0);
  await restored;
  assert.equal(pad.run().active, false);
});
test('missing HidHide never falls back to two visible pads', () => {
  const { pad, start } = rig(true);
  const p = start();
  p.exitCode = 10;
  p.emit('close', 10);
  assert.equal(pad.run().reason, 'hideDriver');
  assert.equal(pad.run().active, false);
});
