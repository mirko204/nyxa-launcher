const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const createUpdates = require('../src/main/updates');
function setup() {
  let now = 0;
  let busy = false;
  const calls = [];
  const updater = new EventEmitter();
  updater.checkForUpdates = async () => calls.push('check');
  const service = createUpdates({
    updater,
    now: () => now,
    busy: () => busy,
    install: () => calls.push('install'),
    publish: (u) => calls.push(u.state),
  });
  return { service, calls, updater, advance: () => (now += 120000), setBusy: (b) => (busy = b) };
}
test('a launch checks once and applies a newly downloaded release once', () => {
  const { service, calls, updater } = setup();
  service.open();
  service.check();
  updater.emit('update-available', { version: '0.5.2' });
  updater.emit('update-downloaded', { version: '0.5.2' });
  service.open();
  assert.deepEqual(calls, ['checking', 'check', 'downloading', 'ready', 'install']);
});
test('a background download waits for a new launch and survives timer checks', () => {
  const { service, calls, updater, advance } = setup();
  service.open();
  advance();
  updater.emit('update-downloaded', { version: '0.5.2' });
  service.check();
  assert.deepEqual(calls, ['checking', 'check', 'ready']);
  service.open();
  assert.equal(calls.at(-1), 'install');
});
test('a game, capture or export postpones installation until a safe reopen', () => {
  const { service, calls, updater, setBusy } = setup();
  service.open();
  setBusy(true);
  updater.emit('update-downloaded', { version: '0.5.2' });
  service.open();
  assert.equal(calls.at(-1), 'ready');
  setBusy(false);
  service.open();
  assert.equal(calls.at(-1), 'install');
});
test('offline startup is retryable and manual checks never trigger a forced restart', () => {
  const { service, calls, updater } = setup();
  service.open();
  updater.emit('error', Error('offline'));
  service.check();
  updater.emit('update-downloaded', { version: '0.5.2' });
  assert.deepEqual(calls, ['checking', 'check', 'error', 'checking', 'check', 'ready']);
});
