const { BrowserWindow, app, shell, screen, dialog, globalShortcut } = require('electron');
const si = require('systeminformation'),
  fs = require('fs'),
  path = require('path'),
  os = require('os');
const { promisify } = require('util'),
  exec = promisify(require('child_process').execFile);
const { profile, statSummary } = require('./core');
const native = app.isPackaged
  ? path.join(process.resourcesPath, 'native')
  : path.resolve(__dirname, '../../native');
const windows = process.platform === 'win32';
const system = (name) => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', name);
const pages = {
  audio: 'sound',
  mixer: 'apps-volume',
  display: 'display',
  hz: 'display-advanced',
  hdr: 'display-advancedcolor',
  night: 'nightlight',
  bluetooth: 'bluetooth',
  wifi: 'network-wifi',
  ethernet: 'network-ethernet',
  network: 'network-status',
  data: 'datausage',
  apps: 'appsfeatures',
  startup: 'startupapps',
  storage: 'storagesense',
  update: 'windowsupdate',
  mouse: 'mousetouchpad',
  keyboard: 'typing',
  power: 'powersleep',
  focus: 'notifications',
  gaming: 'gaming-gamemode',
  rgb: 'personalization-lighting',
  battery: 'batterysaver',
};
const plans = { eco: 'SCHEME_MAX', balanced: 'SCHEME_BALANCED', game: 'SCHEME_MIN', pro: 'SCHEME_MIN' };
async function cmd(file, args, extra = {}) {
  if (!windows) throw Error('Windows requis');
  return (
    await exec(system(file), args, { windowsHide: true, timeout: 12000, maxBuffer: 4e6, ...extra })
  ).stdout.trim();
}
async function ps(script, input = {}) {
  const b = Buffer.from(script, 'utf16le').toString('base64');
  return cmd(
    'WindowsPowerShell/v1.0/powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', b],
    {
      env: { ...process.env, MYRIX_NATIVE: native, MYRIX_REQUEST: JSON.stringify(input) },
    },
  );
}
const icons = new Map();
async function enrich(list) {
  return Promise.all(
    list.map(async ({ exe, ...d }) => {
      if (exe && /^[a-z]:\\/i.test(exe) && /\.exe$/i.test(exe)) {
        if (icons.size > 150) icons.clear();
        if (!icons.has(exe))
          icons.set(
            exe,
            app
              .getFileIcon(exe, { size: 'normal' })
              .then((icon) => icon.toDataURL())
              .catch(() => ''),
          );
        d.icon = await icons.get(exe);
      }
      return d;
    }),
  );
}
let meter,
  peaks = {},
  expiry;
function stopPeaks() {
  clearTimeout(expiry);
  meter?.kill();
  meter = null;
  peaks = {};
}
function levels() {
  if (!windows) return {};
  clearTimeout(expiry);
  expiry = setTimeout(stopPeaks, 1400);
  if (!meter) {
    const script = fs.readFileSync(path.join(native, 'peaks.ps1'), 'utf8');
    const p = (meter = require('node:child_process').spawn(
      system('WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      {
        windowsHide: true,
        env: { ...process.env, MYRIX_NATIVE: native },
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    ));
    p.on('error', () => {});
    p.on('close', () => {
      if (meter === p) stopPeaks();
    });
    require('node:readline')
      .createInterface({ input: p.stdout })
      .on('line', (line) => {
        try {
          if (p === meter) peaks = JSON.parse(line);
        } catch {}
      });
  }
  return peaks;
}

async function mixer(p = {}) {
  const data = { choose: p.choose === true, id: typeof p.id === 'string' ? p.id : '' };
  if (typeof p.app === 'string' && p.app.length <= 260) data.app = p.app;
  for (const k of ['volume', 'balance'])
    if (Number.isInteger(p[k]) && p[k] <= 100 && p[k] >= (k === 'volume' ? 0 : -100)) data[k] = p[k];
  if (typeof p.mute === 'boolean') data.mute = p.mute;
  try {
    return await enrich(JSON.parse(await ps(fs.readFileSync(path.join(native, 'mixer.ps1'), 'utf8'), data)));
  } catch {
    throw Error('Mélangeur indisponible. Vérifie les périphériques dans Son Windows.');
  }
}
const guid = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i;
const currentPlan = async () => (await cmd('powercfg.exe', ['/getactivescheme'])).match(guid)?.[0];
async function power(id) {
  if (!Object.hasOwn(plans, id) && !(id?.length === 36 && guid.test(id))) throw Error('Mode inconnu');
  await cmd('powercfg.exe', ['/setactive', plans[id] || id]);
  return currentPlan();
}
const optional = (p, f = null) => Promise.resolve(p).catch(() => f);
async function hardware() {
  const [gfx, temp, speed, fan, ram] = await Promise.all([
    optional(si.graphics()),
    optional(si.cpuTemperature()),
    optional(si.cpuCurrentSpeed()),
    optional(si.fans?.()),
    optional(si.memLayout(), []),
  ]);
  return {
    gpu: gfx?.controllers || [],
    temperature: temp?.main,
    speed: speed?.avg,
    fan,
    ram: ram[0]?.clockSpeed,
    monitors: screen.getAllDisplays().map((d) => ({
      label: d.label,
      size: d.size,
      scale: d.scaleFactor,
      hz: d.displayFrequency,
      primary: d.id === screen.getPrimaryDisplay().id,
    })),
  };
}
async function network() {
  const list = await si.networkStats('*');
  return list
    .map((x) => ({
      name: x.iface,
      rx: x.rx_sec,
      tx: x.tx_sec,
      up: x.operstate === 'up',
      errors: x.rx_errors + x.tx_errors,
    }))
    .filter((x) => x.up);
}
async function ping() {
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const start = Date.now();
    const ok = await new Promise((resolve) => {
      const s = require('net').connect(443, '1.1.1.1');
      const end = (v) => {
        s.destroy();
        resolve(v);
      };
      s.setTimeout(1500, () => end(false));
      s.once('connect', () => end(true));
      s.once('error', () => end(false));
    });
    samples.push(ok ? Date.now() - start : null);
  }
  return samples;
}
module.exports = function ({ h, data, store, win, stats, send, notify, getGames, video, takeScreenshot }) {
  const processAudio = require('./process-audio').create({ native, send, mixer, data });
  win.webContents?.on('render-process-gone', processAudio.stop);
  win.webContents?.on('did-start-loading', processAudio.stop);
  const spotify = require('./spotify').create({ app, shell, safeStorage: require('electron').safeStorage });
  const apo = require('./eq-link').create({ app, dialog, win, shell, data });
  const eqFile = apo.write;
  const pad = require('./pad')({ native, data, notify, journal: path.join(app.getPath('userData'), 'pad-restore.json'), game: () => sessions.keys().next().value });
  let hud = null;
  function frames() {
    return [...sessions.values()].find((x) => x.monitor)?.monitor?.summary() || null;
  }
  function updateHud() {
    if (!hud || hud.isDestroyed()) return;
    const x = stats(),
      f = frames();
    hud.webContents.send(
      'hud',
      [
        (f?.fps ? f.fps + ' FPS • ' : '') + 'CPU ' + x.cpu + ' %',
        'RAM ' + Math.round((x.ramUsed * 100) / x.ramTotal) + ' %',
      ].join('    '),
    );
  }
  function syncHud() {
    if (!data.settings.hud || !sessions.size) {
      if (hud && !hud.isDestroyed()) hud.destroy();
      hud = null;
      return;
    }
    if (hud) return;
    const area = screen.getPrimaryDisplay().workArea;
    hud = new BrowserWindow({
      x: area.x + 16,
      y: area.y + 16,
      width: 320,
      height: 42,
      frame: false,
      resizable: false,
      skipTaskbar: true,
      focusable: false,
      show: false,
      backgroundColor: '#100c1e',
      opacity: 0.88,
      webPreferences: {
        preload: path.join(__dirname, 'hud.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    hud.setIgnoreMouseEvents(true);
    hud.setAlwaysOnTop(true, 'screen-saver');
    hud.loadFile(path.join(__dirname, '../renderer/hud.html'));
    const id = setInterval(updateHud, 1500);
    hud.on('closed', () => clearInterval(id));
    hud.once('ready-to-show', () => {
      updateHud();
      hud?.showInactive();
    });
  }
  const display = require('./display')({ native, data, store, notify, getGames });
  const ops = {
    display: display.call,
    spotify: spotify.call,
    apo: apo.setup,
    peaks: levels,
    pad: pad.run,
    audioAvailable: () => processAudio.supported,
    captureError: ({ message }) => panel.error(message),
    audioStart: processAudio.start,
    audioStop: processAudio.stop,
    eqFile: () => eqFile(true),
    frames,
    syncHud,
    async batteries() {
      return JSON.parse(await ps(fs.readFileSync(path.join(native, 'battery.ps1'), 'utf8')));
    },
    async speed() {
      const url = 'https://speed.cloudflare.com/__down?bytes=10000000';
      const start = performance.now(),
        response = await require('electron').net.fetch(url, {
          cache: 'no-store',
          signal: AbortSignal.timeout(20000),
        });
      if (!response.ok) throw Error('Serveur de test indisponible');
      const n = (await response.arrayBuffer()).byteLength;
      if (n !== 10000000) throw Error('Transfert incomplet');
      return ((8 * n) / (performance.now() - start) / 1000).toFixed(1);
    },
    async system({ key }) {
      if (!windows) throw Error('Windows requis');
      if (Object.hasOwn(pages, key)) return shell.openExternal('ms-settings:' + pages[key]);
      if (['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos', 'home'].includes(key))
        return shell.openPath(app.getPath(key));
      if (['taskmgr', 'explorer', 'control'].includes(key))
        return shell.openPath(
          key === 'explorer' ? path.join(process.env.SystemRoot, 'explorer.exe') : system(key + '.exe'),
        );
      if (['restart', 'shutdown', 'lock', 'sleep'].includes(key)) {
        const question = {
          restart: 'Redémarrer',
          shutdown: 'Éteindre',
          sleep: 'Mettre en veille',
          lock: 'Verrouiller',
        }[key];
        if (
          (
            await dialog.showMessageBox(win, {
              type: 'question',
              message: question + ' le PC ?',
              detail: 'Enregistre ton travail avant de continuer.',
              buttons: ['Annuler', question],
              defaultId: 0,
              cancelId: 0,
            })
          ).response !== 1
        )
          return;
        if (key === 'lock') return cmd('rundll32.exe', ['user32.dll,LockWorkStation']);
        if (key === 'sleep')
          return ps(
            'Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.Application]::SetSuspendState("Suspend",$false,$false)',
          );
        return cmd('shutdown.exe', [key === 'restart' ? '/r' : '/s', '/t', '0']);
      }
    },
    async media({ key }) {
      const k = { previous: 177, next: 176, play: 179, mute: 173, up: 175, down: 174 }[key];
      if (!Number.isInteger(k)) return;
      return ps(
        `Add-Type -Name Keys -Namespace Myrix -MemberDefinition '[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern void keybd_event(byte k,byte s,uint f,System.UIntPtr e);';[Myrix.Keys]::keybd_event(${k},0,0,[UIntPtr]::Zero);[Myrix.Keys]::keybd_event(${k},0,2,[UIntPtr]::Zero)`,
      );
    },
    mixer,
    hardware,
    network,
    ping,
    async disks() {
      return si.fsSize();
    },
    async processes() {
      return (await si.processes()).list
        .sort((a, b) => b.memRss - a.memRss)
        .slice(0, 20)
        .map(({ name, pid, cpu, memRss }) => ({ name, pid, cpu, memRss }));
    },
    async plan({ key }) {
      if (!Object.hasOwn(plans, key)) throw Error('Mode invalide');
      await power(key);
      data.settings.powerMode = key;
      store.save();
      return key;
    },
    async brightness({ value }) {
      if (Number.isInteger(value) && value >= 0 && value <= 100)
        return ps(
          `$ErrorActionPreference='Stop'; $m=Get-CimInstance -Namespace root/WMI -Class WmiMonitorBrightnessMethods; if(!$m){throw 'Ecran incompatible'}; $m | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{Timeout=[uint32]1;Brightness=[byte]${value}}`,
        );
    },
    async music({ id }) {
      if (!getGames().some((g) => g.id === id)) return;
      const r = await dialog.showOpenDialog(win, {
        properties: ['openFile'],
        filters: [{ name: 'Musique', extensions: ['mp3', 'wav', 'ogg', 'm4a'] }],
      });
      if (!r.canceled) return require('url').pathToFileURL(r.filePaths[0]).href;
    },
    async uninstall({ id }) {
      const g = getGames().find((x) => x.id === id);
      if (g?.platform === 'steam' && Number.isInteger(g.steamAppId))
        return shell.openExternal('steam://uninstall/' + g.steamAppId);
      return ops.system({ key: 'apps' });
    },
    fullscreen() {
      win.setFullScreen(!win.isFullScreen());
      return win.isFullScreen();
    },
    openOverlay() {
      overlay();
    },
    closeOverlay() {
      closeOverlay();
    },
    async browse({ root, parts = [] }) {
      if (
        !['documents', 'downloads', 'music', 'videos', 'pictures', 'desktop'].includes(root) ||
        !Array.isArray(parts) ||
        parts.some((x) => typeof x !== 'string' || !x || /[\\/:]/.test(x) || /^\.+$/.test(x))
      )
        throw Error('Dossier invalide');
      const base = await fs.promises.realpath(app.getPath(root)),
        dir = await fs.promises.realpath(path.join(base, ...parts));
      if (dir !== base && !dir.startsWith(base + path.sep)) throw Error('Dossier extérieur');
      const files = await fs.promises.readdir(dir, { withFileTypes: true });
      return files
        .filter((x) => x.isDirectory() || x.isFile())
        .map((x) => ({ name: x.name, folder: x.isDirectory() }))
        .sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name))
        .slice(0, 500);
    },
    async reveal({ root, parts }) {
      if (!parts?.length) return;
      const list = await ops.browse({ root, parts: parts.slice(0, -1) });
      if (list.some((f) => f.name === parts.at(-1)))
        shell.showItemInFolder(path.join(app.getPath(root), ...parts));
    },
  };
  h('pc:run', async (name, args = {}) => {
    if (!Object.hasOwn(ops, name)) throw Error('Action inconnue');
    try {
      return await ops[name](args);
    } catch (e) {
      throw Error(
        name === 'plan'
          ? 'Mode indisponible sur ce PC'
          : name === 'brightness'
            ? 'Écran incompatible avec ce réglage'
            : String(e.message).split('\n')[0].slice(0, 140),
      );
    }
  });
  const panel = require('./overlay')({
    data,
    store,
    stats,
    frames,
    mixer,
    spotify: spotify.call,
    peaks: levels,
    media: ops.media,
    send,
    video,
    takeScreenshot,
    notify,
  });
  const overlay = panel.toggle,
    closeOverlay = panel.close;
  let stopping = false;
  const sessions = new Map();
  if (windows) pad.configure();
  let chain = Promise.resolve();
  function schedule(fn) {
    chain = chain.then(fn).catch(() => notify('Profil', 'Certains réglages sont indisponibles.'));
  }
  function start(id, exe) {
    display.start(id);
    const p = profile(data.overrides[id]?.pc);
    const values = [];
    const sample = () => {
      const x = stats();
      values.push({ cpu: x.cpu, ram: Math.round((100 * x.ramUsed) / x.ramTotal) });
      if (values.length > 10000) values.shift();
    };
    const record = { values, timer: setInterval(sample, 10000), p };
    if (windows && exe && data.settings.fpsMonitor && !sessions.size)
      record.monitor = require('./frames').observe(native, exe, () =>
        notify('FPS indisponibles', 'PresentMon ne reçoit pas de mesures pour ce jeu.'),
      );
    sessions.set(id, record);
    pad.sync();
    syncHud();
    send('pc:gaming', true);
    if (sessions.size !== 1 || !windows) return;
    schedule(async () => {
      const restore = {};
      if (p.plan) {
        const saved = await optional(currentPlan());
        if (saved) {
          const applied = await optional(power(p.plan));
          if (applied) restore.power = { saved, applied };
        }
      }
      if (p.volume !== undefined || p.apps?.length) {
        const devices = await optional(mixer(), []);
        restore.channels = [];
        for (const d of devices) {
          const volume =
            d.kind === 'App'
              ? p.apps?.find((a) => a.name === d.name)?.volume
              : d.kind === 'Render' && d.main
                ? p.volume
                : undefined;
          if (volume !== undefined && (await optional(mixer({ id: d.id, volume }))))
            restore.channels.push({ id: d.id, saved: d.volume, applied: volume });
        }
      }
      record.restore = restore;
      if ((p.plan && !restore.power) || (p.volume !== undefined && !restore.channels?.length))
        notify('Profil', 'Un réglage n’a pas pu être appliqué.');
    });
  }
  function stop(id) {
    display.stop(id);
    const record = sessions.get(id);
    if (!record) return;
    clearInterval(record.timer);
    record.monitor?.stop();
    sessions.delete(id);
    pad.sync();
    syncHud();
    const session = data.sessions.findLast((s) => s.gameId === id);
    if (session) {
      session.metrics = statSummary(record.values);
      session.frames = record.monitor?.summary() || null;
    }
    store.save();
    schedule(async () => {
      const r = record.restore || {};
      if (r.power && (await optional(currentPlan())) === r.power.applied)
        await optional(power(r.power.saved));
      if (r.channels?.length) {
        const devices = await mixer();
        for (const c of r.channels) {
          const v = devices.find((d) => d.id === c.id);
          if (v?.volume === c.applied) await optional(mixer({ id: v.id, volume: c.saved }));
        }
      }
    });
    if (!sessions.size) {
      send('pc:gaming', false);
      if (data.settings.consoleMode && !stopping) {
        win.restore();
        win.show();
        win.setFullScreen(true);
      }
    }
  }
  return {
    start,
    stop,
    overlay,
    closeOverlay,
    eqFile,
    eqState: apo.state,
    syncPad: () => windows && pad.configure(),
    preparePad: pad.prepare,
    quiet: () => [...sessions.values()].some((s) => s.p.quiet),
    shutdown: () => {
      stopping = true;
      spotify.close();
      panel.destroy();
      const restored = pad.stop();
      stopPeaks();
      processAudio.stop();
      for (const id of sessions.keys()) stop(id);
      return Promise.all([chain, restored, display.shutdown()]);
    },
  };
};
