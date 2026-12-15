const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);
const channels = [
  'state:get', 'games:scan', 'games:launch', 'games:override', 'games:pickImage', 'games:resetImages',
  'games:addCustom', 'games:removeCustom', 'games:openFolder', 'games:description',
  'settings:set', 'settings:pickBackground', 'profile:set', 'profile:pickAvatar',
  'notifications:read', 'notifications:clear',
  'captures:list', 'captures:open', 'captures:reveal', 'captures:trash', 'captures:openFolder',
  'captures:addFolder', 'captures:removeFolder', 'captures:screenshot', 'captures:recordState', 'captures:saveRecording',
  'sys:stats', 'update:get', 'update:check', 'update:install', 'win:minimize', 'win:maximize', 'win:close', 'win:quit', 'app:openExternal',
];
const api = {};
for (const ch of channels) api[ch] = invoke(ch);

const events = ['notify', 'games:updated', 'state:running', 'record:toggle', 'captures:changed', 'win:maximized', 'update:state'];
api.on = (ch, fn) => {
  if (!events.includes(ch)) return;
  ipcRenderer.on(ch, (_e, payload) => fn(payload));
};

contextBridge.exposeInMainWorld('myrix', api);
