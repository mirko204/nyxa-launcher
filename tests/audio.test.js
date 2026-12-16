const test = require('node:test');
const assert = require('node:assert/strict');
const eq = require('../src/renderer/equalizer');
const { sources } = require('../src/main/process-audio');
test('EQ bands, headroom and APO export use the same validated curve', () => {
  const curve = eq.curve('custom', [99, -99, NaN, 0, '4\nInclude: file']);
  assert.deepEqual(curve, [12, -12, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(eq.curve('fps').length, 10);
  assert.deepEqual(eq.curve('constructor'), Array(10).fill(0));
  assert.match(eq.exportText(curve), /^Preamp: -12 dB/);
  assert.equal(eq.exportText(curve).split('Filter ').length, 11);
  assert.doesNotMatch(eq.exportText(curve), /Include/);
});
test('isolated capture never silently falls back to all PC audio', () => {
  const apps = [
    { name: 'apex', pid: 44, kind: 'App' },
    { name: 'Discord', pid: 201, kind: 'App' },
    { name: 'Discord', pid: 201, kind: 'App' },
  ];
  assert.throws(() => sources([], 'apex', true));
  assert.throws(() => sources(apps, 'apex2', false));
  assert.deepEqual(sources(apps, 'apex', false), [{ key: 'recordSystemGain', pid: 44 }]);
  assert.deepEqual(sources(apps, 'apex', true), [
    { key: 'recordSystemGain', pid: 44 },
    { key: 'recordChatGain', pid: 201 },
  ]);
  assert.throws(() => sources(apps, 'Discord', true));
});
