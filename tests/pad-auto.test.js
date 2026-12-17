const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { EventEmitter } = require('node:events');
const makePad = require('../src/main/pad');
const { profile, selectBits } = require('../src/renderer/controls');

const settings = () => ({
  stickAuto: true,
  stickExclusive: false,
  stickProfiles: {
    global: [
      { bits: 8, curve: 2, zone: 6 },
      { bits: 9, curve: 1, zone: 4 },
    ],
  },
});
function setup(s = settings()) {
  const procs = [],
    notices = [];
  let game;
  const pad = makePad({
    data: { settings: s },
    native: 'test',
    game: () => game,
    notify: (...args) => notices.push(args),
    launch: (_, exclusive, journal, recover, auto) => {
      const p = Object.assign(new EventEmitter(), {
        exclusive,
        auto,
        stdout: new PassThrough(),
        stdin: new PassThrough(),
        writes: [],
      });
      p.stdin.on('data', (d) => p.writes.push(String(d).trim()));
      p.close = (code) => {
        p.exitCode = code;
        p.emit('close', code);
      };
      p.line = (line) => p.stdout.write(line + '\n');
      procs.push(p);
      return p;
    },
  });
  pad.configure();
  return {
    procs,
    pad,
    s,
    notices,
    game: (id) => {
      game = id;
      pad.sync();
    },
  };
}

test('one click applies 8 to 12 bits to both sticks while keeping per-stick curves and game profiles', () => {
  const s = settings();
  for (const bits of [8, 9, 10, 11, 12, 0]) {
    const values = selectBits(s, 'global', bits);
    assert.deepEqual(
      values,
      s.stickProfiles.global.map((v) => ({ ...v, bits })),
    );
    const copy = JSON.parse(JSON.stringify({ ...s, stickProfiles: { ...s.stickProfiles, abc: values } }));
    assert.deepEqual(profile(copy, 'abc'), values);
    assert.deepEqual(profile(copy, 'global'), s.stickProfiles.global);
  }
});
test('auto starts without UI, waits indefinitely, applies the latest settings and verifies before claiming success', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { procs, pad, s, game } = setup();
  const p = procs[0];
  assert.ok(p.exclusive && p.auto);
  p.line('phase waiting');
  t.mock.timers.tick(180000);
  assert.ok(pad.run().waiting);
  s.stickProfiles.global = selectBits(s, 'global', 10);
  pad.configure();
  pad.configure();
  assert.equal(procs.length, 1);
  assert.equal(p.writes.at(-1), '10 6 2 10 4 1 2');
  p.line('phase hide');
  p.line('0 1 2 0 0 0 0');
  assert.ok(!pad.run().active);
  p.line('exclusive');
  p.line('0 1 2 0 0 0 0');
  assert.deepEqual(pad.run().bits, [10, 10]);
  s.stickProfiles.abc = selectBits(s, 'abc', 12);
  game('abc');
  assert.match(p.writes.at(-1), /^12 6 2 12 4 1 /);
  game();
  assert.match(p.writes.at(-1), /^10 6 2 10 4 1 /);
  assert.equal(procs.length, 1);
  pad.stop();
  p.close(0);
});
test('lost dongle reconnects once, intentional stop and shutdown never respawn', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { procs, pad, notices, s } = setup();
  const p = procs[0];
  p.line('exclusive');
  p.line('0 1 1 0 0 0 0');
  assert.ok(pad.run().active);
  p.close(7);
  assert.ok(!pad.run().levels);
  t.mock.timers.tick(3000);
  assert.equal(procs.length, 2);
  assert.equal(notices.length, 0);
  s.stickAuto = false;
  pad.configure();
  assert.equal(procs[1].writes.at(-1), 'stop');
  procs[1].close(0);
  t.mock.timers.tick(30000);
  assert.equal(procs.length, 2);
  s.stickAuto = true;
  pad.configure();
  procs[2].close(7);
  pad.stop();
  t.mock.timers.tick(10000);
  assert.equal(procs.length, 3);
});
test('driver errors stop retries without enabling duplicate devices', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pad, procs } = setup();
  procs[0].close(10);
  t.mock.timers.tick(180000);
  assert.equal(procs.length, 1);
  assert.equal(pad.run().reason, 'hideDriver');
  pad.run({ action: 'start' });
  assert.equal(procs.length, 2);
  assert.ok(procs[1].exclusive);
  pad.stop();
  procs[1].close(0);
});
test('first choice activates automatic output, disabling it persists', () => {
  const { pad, procs, s } = setup({ stickAuto: true, stickProfiles: {} });
  assert.equal(procs.length, 0);
  s.stickProfiles.global = selectBits(s, 'global', 8);
  pad.configure();
  assert.equal(procs.length, 1);
  assert.match(procs[0].writes[0], /^8 0 1 8 0 1 /);
  s.stickAuto = false;
  pad.configure();
  procs[0].close(0);
  assert.equal(setup(s).procs.length, 0);
});
test('the game preset is sent before launch and the global profile returns on exit', async () => {
  const { procs, pad, s, game } = setup();
  const p = procs[0];
  s.stickProfiles.abc = selectBits(s, 'global', 11);
  p.line('exclusive');
  p.line('0 1 1 0 0 0 0');
  const ready = pad.prepare('abc');
  assert.match(p.writes.at(-1), /^11 6 2 11 4 1 2/);
  p.line('0 1 2 0 0 0 0');
  await ready;
  game('abc');
  assert.equal(p.writes.length, 2);
  game();
  assert.match(p.writes.at(-1), /^8 6 2 9 4 1 3/);
  pad.stop();
  p.close(0);
});
test('a late receiver already hidden by the old software can be recognized', () => {
  const { alreadyHidden } = require('../native/pad-exclusive.cjs');
  const base = 'USB\\VID_045E&PID_028E\\A';
  const d = {
    present: true,
    gamingDevice: true,
    baseContainerDeviceInstancePath: base,
    deviceInstancePath: 'HID\\VID_045E&PID_028E&IG_00\\6&0123&0&0000',
  };
  const io = { inventory: () => JSON.stringify([{ devices: [d] }]) };
  assert.ok(alreadyHidden(io, { on: true, hidden: [base] }));
  assert.ok(!alreadyHidden(io, { on: true, hidden: ['OTHER'] }));
});
test('Rocket League only starts with the verified virtual slot and no extra DirectInput pad', async () => {
  const { pad, procs } = setup();
  const p = procs[0];
  p.line('exclusive');
  p.line('0 1 1 0 0 0 0');
  for (const [result, expected] of [
    ['2 1', true],
    ['2 2', false],
    ['3 1', false],
    ['1 1', false],
    ['invalid', false],
  ]) {
    assert.equal(await pad.prepare('rl', true, async () => result), expected);
  }
  pad.stop();
  p.close(0);
});
test('Rocket League waiting state allows keyboard only when both APIs are empty', async () => {
  const { pad, procs } = setup();
  const p = procs[0];
  p.line('phase waiting');
  assert.equal(await pad.prepare('rl', true, async () => '0 1'), false);
  assert.equal(await pad.prepare('rl', true, async () => '0 0'), true);
  pad.stop();
  p.close(0);
});
