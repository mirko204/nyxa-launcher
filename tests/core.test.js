const test = require('node:test'),
  assert = require('node:assert/strict');
const { lastSegments, profile, chooseArt, range, statSummary } = require('../src/main/core');
test('replay ignores incomplete chunks', () =>
  assert.deepEqual(lastSegments(['00000003.mkv', '00000000.mkv', '00000002.mkv', '00000001.mkv', 'notes'], 4), [
    '00000001.mkv',
    '00000002.mkv',
  ]));
test('profile preserves zero, ignores invalid fields', () =>
  assert.deepEqual(profile({ volume: 0, plan: 'bad', quiet: true, command: 'test' }), { volume: 0, quiet: true }));
test('separate game images survive offline refresh', () =>
  assert.deepEqual(chooseArt({ hero: null, logo: 'new' }, { hero: 'a', logo: 'b', tile: 'c' }), {
    hero: 'a',
    logo: 'new',
    tile: 'c',
  }));
test('reject invalid video bounds', () => {
  assert.throws(() => range(2, 1));
  assert.throws(() => range('xxx', 5));
  assert.deepEqual(range(1, 3), [1, 2]);
});
test('session has no fake metrics', () => {
  assert.equal(statSummary([]), null);
  assert.deepEqual(
    statSummary([
      { cpu: 10, ram: 55 },
      { cpu: 40, ram: 60 },
    ]),
    { cpu: 25, ram: 60 },
  );
});
test('PresentMon separates swap chains, measures FPS and worst 1%', () => {
  const c = new (require('../src/main/frames').Counter)();
  assert.equal(c.summary(), null);
  c.read('Application,SwapChainAddress,MsBetweenPresents');
  for (let i = 0; i < 99; i++) c.read('game.exe,A,10');
  c.read('game.exe,B,900');
  c.read('game.exe,A,50');
  assert.equal(c.summary().avg, 96);
  assert.equal(c.summary().low, 20);
});
