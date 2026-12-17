const test = require('node:test');
const assert = require('node:assert/strict');
const { duration, parseLibrary, create } = require('../src/main/accounts');
const { snapshot } = require('../src/main/playtime');
const g = { id: 'epic:rl', name: 'Rocket League', platform: 'epic' };
const line = (x, y, text) => [x, y, Math.round(text.length * 8), 16, text].join('\t');
const report = (time = '32 h 17 min') =>
  [
    line(610, 8, 'Temps'),
    line(658, 9, 'de jeu'),
    line(70, 80, 'Rocket'),
    line(125, 82, 'League®'),
    line(602, 79, time),
    line(930, 80, '9 Go'),
    line(603, 120, '999 h'),
  ].join('\r\n');
test('recognise French and English durations without ambiguous dates or sizes', () => {
  for (const [key, value] of [
    ['1 j 3 h 8 min', 1628],
    ['24.5 hrs', 1470],
    ['23,5 h', 1410],
    ['15m', 15],
    ['2h 72m', null],
    ['5 Go', null],
    ['Yesterday', null],
    ['2026', null],
    ['1.5h30min', null],
  ])
    assert.equal(duration(key), value);
});
test('Epic requires the play time header, a unique title, and one aligned duration', () => {
  assert.equal(parseLibrary(report(), [g])[0].minutes, 1937);
  for (const source of [
    report().replace('Temps', 'Espace'),
    report('3 Go'),
    report() + '\n' + line(740, 78, '8 h'),
    report().replace('Rocket', 'Pocket'),
  ])
    assert.deepEqual(parseLibrary(source, [g]), []);
  assert.deepEqual(parseLibrary(report(), [g, { ...g, id: 'another' }]), []);
});
test('no background scan before opt-in and approval; no guessing, double counting, or overwrite of a manual total', async () => {
  const data = { overrides: {}, sessions: [] };
  let text = report(),
    reads = 0,
    updates = 0;
  const run = create({
    data,
    games: () => [g],
    busy: () => false,
    save() {},
    changed() {
      updates++;
    },
    read: async () => {
      reads++;
      return text;
    },
  });
  await run('auto');
  assert.equal(reads, 0);
  await run('read');
  assert.equal(updates, 0);
  assert.equal((await run('apply', 'other')).error, 'expired');
  await run('apply', g.id);
  assert.equal(snapshot(g, data, 0).timeSource, 'Epic Games');
  await run('auto');
  assert.equal(reads, 1);
  await run('toggle');
  data.sessions.push({ gameId: g.id, start: 0, end: 60000 });
  text = report('32 h 18 min');
  await run('auto');
  assert.equal(updates, 2);
  assert.equal(snapshot(g, data, 60000).playMs, 1938 * 60000);
  text = report('932 h 18 min');
  await run('auto');
  text = report('32 h 16 min');
  await run('auto');
  assert.equal(updates, 2);
  data.overrides[g.id] = { clock: { total: 60000, local: 60000 } };
  text = report('32 h 19 min');
  await run('auto');
  assert.equal(updates, 2);
});
