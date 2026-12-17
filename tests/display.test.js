const test = require('node:test');
const assert = require('node:assert/strict');
const display = require('../src/main/display');
const p = {
  id: 123,
  mode: [1750, 1080, 160],
  scale: 1,
  colors: [0, 100, 120, 0, 6500],
  rgb: [110, 95, 95, 100],
};
function setup(error) {
  const commands = [],
    data = {};
  const api = display({
    data,
    store: { save() {} },
    getGames: () => [{ id: 'rl' }],
    notify() {},
    request: async (line) => {
      commands.push(line);
      return { error: error?.(line) };
    },
  });
  return { api, commands, data };
}
test('only tested game settings are saved, then restored after the right game', async () => {
  const { api, commands, data } = setup();
  await api.call({ op: 'test', game: 'rl', p });
  assert.deepEqual(data.screenProfiles, {});
  await api.call({ op: 'keep', game: 'rl', p: { ...p, id: 42 } });
  assert.equal(data.screenProfiles.rl.id, 123);
  await api.start('rl');
  await api.call({ op: 'undo' });
  await api.stop('other');
  await api.stop('rl');
  assert.deepEqual(
    commands.map((x) => x.split(' ')[0]),
    ['test', 'save', 'game', 'undo'],
  );
  assert.equal(commands[2], 'game 123 1750 1080 160 1 0 100 120 0 6500 110 95 95 100');
});
test('refused mode and expired confirmations never create profiles', async () => {
  for (const failed of ['test', 'save']) {
    const { api, data } = setup((line) => (line.startsWith(failed) ? 'mode' : ''));
    await assert.rejects(async () => {
      await api.call({ op: 'test', game: 'rl', p });
      await api.call({ op: 'keep', game: 'rl' });
    }, /Windows/);
    assert.deepEqual(data.screenProfiles, {});
  }
});
test('reject invalid numeric input before sending to the native worker', async () => {
  const { api, commands } = setup();
  for (const mode of [
    [0, 0, 0],
    [1920, 1080, '60\nkeep'],
    [1920, 1080, Infinity],
  ])
    await assert.rejects(api.call({ op: 'test', p: { ...p, mode } }));
  assert.deepEqual(commands, []);
});
test('shutdown cancels unconfirmed previews and resets', async () => {
  const { api, commands } = setup();
  await api.call({ op: 'test', p });
  await api.call({ op: 'reset', id: p.id });
  await api.shutdown();
  assert.deepEqual(commands.slice(1), ['undo', 'reset 123', 'undo']);
});
