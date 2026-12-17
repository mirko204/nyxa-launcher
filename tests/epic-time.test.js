const test = require('node:test');
const assert = require('node:assert/strict');
const { snapshot } = require('../src/main/playtime');
const { create, syncTotals } = require('../src/main/epic-time');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const g = { id: 'epic:Sugar', platform: 'epic' };
test('Epic exact ID, seconds, no duplicates, no regressions or live overrides', () => {
  const data = { sessions: [{ gameId: g.id, start: 0, end: 5000 }], overrides: {} };
  const sync = (n, active = []) =>
    syncTotals(
      data,
      [g],
      [
        ['sugar', n],
        ['SUGAR', n],
        ['sugar2', 999999],
      ],
      'A',
      active,
    );
  assert.equal(sync(3600), 1);
  assert.equal(snapshot(g, data, 5000).playMs, 3600000);
  data.sessions[0].end = 65000;
  sync(3600);
  sync(3300);
  sync(4320, [g.id]);
  assert.equal(snapshot(g, data, 65000).playMs, 3660000);
  sync(3660);
  assert.equal(snapshot(g, data, 65000).playMs, 3660000);
  data.overrides[g.id] = { clock: { total: 42, local: 65000 } };
  sync(4200);
  assert.equal(snapshot(g, data, 65000).playMs, 42);
});
test('session survives restart in encrypted storage, no secret returned, no polling after unlink', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'myrix-epic-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'epic.bin');
  let calls = 0;
  const opt = {
    file,
    data: { sessions: [], overrides: {} },
    games: () => [g],
    running: () => [],
    save() {},
    changed() {},
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (s) => Buffer.from(Buffer.from(s).toString('base64')),
      decryptString: (b) => Buffer.from(b.toString(), 'base64').toString(),
    },
    run: async (req) => {
      calls++;
      return { account: 'A', refresh: 'not-a-real-session', rows: [['Sugar', 3600]] };
    },
  };
  const call = create(opt);
  await call('auto');
  assert.equal(calls, 0);
  const state = await call('code', 'abcdefghijklmnopqrst');
  assert.equal(state.count, 1);
  assert.equal(state.refresh, undefined);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('not-a-real-session'));
  const again = create(opt);
  await again('auto');
  assert.equal(calls, 2);
  await again('unlink');
  await again('auto');
  assert.equal(calls, 2);
  assert.equal(fs.existsSync(file), false);
});
test('only an Epic browser login can be opened', async () => {
  const call = create({
    file: 'not-a-file',
    safeStorage: { isEncryptionAvailable: () => true },
    run: async () => ({ url: 'https://example.com/id/login' }),
    shell: { openExternal: () => assert.fail() },
  });
  assert.equal((await call('login')).error, 'offline');
});
