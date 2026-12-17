const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { catalog, createApps } = require('../src/main/windows-apps');
const clock = require('../src/main/playtime');
const { readSteamPlaytime } = require('../src/main/detect');
test('Start menu deduplicates AppIDs, excludes games and never accepts arbitrary launch arguments', async () => {
  const rows = catalog(
    [
      { name: 'Spotify', app: 'Spotify!App', png: 'iVBORw0KGgo=' },
      { name: 'Spotify', app: 'spotify!app', png: 'iVBORw0KGgo=' },
      { name: 'Apex', app: 'steam.app.1172470' },
      { name: 'Fortnite', app: 'Fortnite!app' },
      { name: 'Myrix', app: 'myrix' },
      { name: 'Bad', app: 'bad"' },
    ],
    [{ name: 'Apex Legends', steamAppId: 1172470 }, { name: 'Fortnite' }],
  );
  assert.equal(rows.size, 1);
  assert.match([...rows.values()][0].icon, /^data:image/);
  await assert.rejects(createApps(() => []).open('cmd.exe'), /introuvable/);
});
test('Steam imports the selected account even if another localconfig is newer', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'myrix-steam-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const u of [12, 22]) {
    const dir = path.join(root, 'userdata', String(u), 'config');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'localconfig.vdf'),
      '"UserLocalConfigStore" { "Software" { "valve" { "Steam" { "apps" { "42" { "Playtime" "' +
        u +
        '" } } } } } }',
    );
  }
  assert.equal(readSteamPlaytime(root, '0xc')[42].minutes, 12);
  assert.equal(readSteamPlaytime(root, 22)[42].minutes, 22);
  assert.equal(readSteamPlaytime(root, 33)[42], undefined);
});
test('Steam baseline, new Myrix session, rescan, and platform catch-up are counted once', () => {
  const g = { id: 'steam:42', platform: 'steam', importedMinutes: 120, timeAccount: '12' };
  const data = { overrides: {} };
  const min = 60000;
  clock.syncClock(g, data, 10 * min);
  clock.syncClock(g, data, 20 * min);
  assert.equal(clock.snapshot(g, data, 20 * min).playMs, 130 * min);
  g.importedMinutes = 130;
  clock.syncClock(g, data, 20 * min);
  assert.equal(clock.snapshot(g, data, 20 * min).playMs, 130 * min);
});
test('Epic manual total only adds later sessions and resets without deleting history', () => {
  const g = { id: 'epic:rl' };
  const data = { overrides: {}, sessions: [{ gameId: g.id, start: 0, end: 60000 }] };
  clock.setTime(data, g.id, 600);
  assert.equal(clock.snapshot(g, data, 120000).playMs, 601 * 60000);
  assert.throws(() => clock.setTime(data, g.id, -1));
  clock.setTime(data, g.id, null);
  assert.equal(clock.snapshot(g, data, 120000).playMs, 120000);
  assert.equal(data.sessions.length, 1);
});
