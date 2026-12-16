const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'myrix-state-'));
const requireId = require.resolve('electron');
const mock = {
  app: { getPath: () => temp, isPackaged: false },
  screen: {
    getAllDisplays: () => [],
    getCursorScreenPoint: () => ({ x: -1300, y: 0 }),
    getDisplayNearestPoint: (p) => ({ bounds: { x: -1920, y: 0, width: 1920, height: 1080 } }),
  },
  ipcMain: {
    handle(k, fn) {
      this[k] = fn;
    },
    removeHandler(k) {
      delete this[k];
    },
  },
  globalShortcut: {},
  shell: {},
  dialog: {},
  BrowserWindow: class extends EventEmitter {
    constructor(options) {
      super();
      mock.panel = this;
      this.options = options;
      this.webContents = { setWindowOpenHandler() {}, on() {} };
    }
    setAlwaysOnTop() {}
    setContentProtection() {}
    setMenu() {}
    show() {
      this.shown = true;
    }
    focus() {}
    async loadFile(file) {
      assert.ok(fs.existsSync(file));
      this.emit('ready-to-show');
    }
    isDestroyed() {
      return !!this.dead;
    }
    destroy() {
      this.dead = true;
      this.emit('closed');
    }
  },
  desktopCapturer: {},
};
require.cache[requireId] = { loaded: true, exports: mock };
const store = require('../src/main/store');
test.after(() => {
  store.flush();
  fs.rmSync(temp, { recursive: true, force: true });
});
test('old settings keep user preferences and acquire new defaults', () => {
  fs.writeFileSync(
    path.join(temp, 'myrix-data.json'),
    JSON.stringify({ settings: { accent: '#112233' }, profile: { name: 'M' }, sessions: [] }),
  );
  const data = store.load();
  assert.equal(data.settings.accent, '#112233');
  assert.equal(data.settings.recordMic, false);
  assert.equal(data.settings.recordMicGain, 100);
  assert.equal(data.settings.recordSystemGain, 100);
  assert.equal(data.settings.replayDuration, 30);
  assert.equal(data.profile.name, 'M');
});
test('overlay leaves the launcher minimized, sessions persist and file navigation is restricted', async () => {
  const actions = {},
    events = [],
    calls = [];
  const win = {
    isVisible: () => true,
    isMinimized: () => true,
    isFocused: () => false,
    restore() {
      calls.push('restore');
    },
    show() {},
    focus() {},
    minimize() {
      calls.push('minimize');
    },
    setAlwaysOnTop(v) {
      calls.push(v);
    },
  };
  const data = store.get();
  data.sessions = [{ gameId: 'test', start: Date.now(), end: Date.now() }];
  data.overrides.test = { pc: { quiet: true } };
  const pc = require('../src/main/pc')({
    data,
    store,
    win,
    stats: () => ({ cpu: 10, ramUsed: 10, ramTotal: 20 }),
    send: (...msg) => events.push(msg),
    notify: () => {},
    getGames: () => [],
    h: (key, handler) => (actions[key] = handler),
  });
  const run = actions['pc:run'];
  pc.overlay();
  const w = mock.panel,
    rpc = mock.ipcMain['overlay:run'];
  assert.equal(w.options.transparent, true);
  assert.equal(w.options.x, -1920);
  assert.equal(w.options.webPreferences.sandbox, true);
  assert.ok(w.shown);
  const event = { sender: w.webContents };
  await assert.rejects(rpc({ sender: {} }, 'state'));
  await assert.rejects(rpc(event, 'system', { key: 'shutdown' }));
  await rpc(event, 'layout', { sound: { x: 10, y: 15, w: 308, h: 380 }, bogus: { x: 9 } });
  assert.equal((await rpc(event, 'state')).layout.sound.x, 10);
  assert.equal((await rpc(event, 'state')).layout.bogus, undefined);
  await rpc(event, 'replay');
  assert.deepEqual(events, [['record:toggle', true]]);
  pc.overlay();
  assert.ok(w.dead);
  await assert.rejects(rpc(event, 'state'));
  assert.deepEqual(calls, []);
  await assert.rejects(run('browse', { root: 'downloads', parts: ['..'] }));
  await assert.rejects(run('constructor', {}));
  assert.equal((await run('browse', { root: 'documents' }))[0].name, 'myrix-data.json');
  pc.start('test');
  assert.equal(pc.quiet(), true);
  pc.stop('test');
  assert.equal(pc.quiet(), false);
  await pc.shutdown();
  store.flush();
  assert.equal(store.load().sessions.length, 1);
});
test('all supported video and PC calls are on the preload allowlist', () => {
  let exposed;
  mock.ipcRenderer = new EventEmitter();
  mock.contextBridge = {
    exposeInMainWorld: (k, v) => {
      exposed = v;
    },
  };
  require('../src/main/preload');
  for (const k of [
    'pc:run',
    'art:refresh',
    'video:begin',
    'video:write',
    'video:end',
    'video:save',
    'video:export',
    'video:sources',
    'video:source',
  ])
    assert.equal(typeof exposed[k], 'function');
  assert.equal(exposed.exec, undefined);
});
