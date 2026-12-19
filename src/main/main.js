const {
  app,
  BrowserWindow,
  ipcMain,
  shell,
  dialog,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  desktopCapturer,
  session,
  screen,
  Notification,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const store = require('./store');
const clock = require('./playtime');
const windowsApps = require('./windows-apps').createApps(() => games);
const { detectAll } = require('./detect');
const { Tracker } = require('./tracker');
const captures = require('./captures');
const art = require('./art');
const imgcache = require('./imgcache');
imgcache.registerScheme();
const { autoUpdater } = require('electron-updater');

const APP_NAME = 'Myrix';
const ROOT = path.join(__dirname, '..', '..');
const ICON = path.join(ROOT, 'assets', 'icon.png');

app.setName(APP_NAME);
const preview = app.isPackaged && fs.existsSync(path.join(process.resourcesPath, 'portable.txt'));
if (preview) {
  const original = app.getPath('userData'),
    dest = path.join(app.getPath('appData'), 'Myrix-0.5');
  fs.mkdirSync(dest, { recursive: true });
  app.setPath('userData', dest);
  app.setPath('sessionData', dest);
  const file = 'myrix-data.json';
  if (!fs.existsSync(path.join(dest, file))) {
    try {
      const previous = JSON.parse(fs.readFileSync(path.join(original, file), 'utf8'));
      previous.settings = { ...previous.settings, openAtLogin: false, startMinimized: false, consoleMode: false };
      fs.writeFileSync(path.join(dest, file), JSON.stringify(previous), { flag: 'wx' });
    } catch {}
  }
}

if (process.platform === 'win32') app.setAppUserModelId(preview ? 'com.mirko.myrix.preview' : 'com.mirko.myrix');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

const data = store.load();
delete data.epicAuto;
// Pseudo par défaut : le nom de la session Windows (ex. « Mirko »)
if (!data.profile.name || data.profile.name === 'Joueur') {
  const u = os.userInfo().username || 'Joueur';
  data.profile.name = u.charAt(0).toUpperCase() + u.slice(1);
}
if (data.settings.disableGpu) app.disableHardwareAcceleration();

let win = null;
let tray = null;
let quitting = false;
let games = [];
let tracker = null;
const rocketApi = require('./rocket');
let pc, video, epicTime, rocketProfile;
const { chooseArt, profile } = require('./core');

/* ---------------- Fenêtre ---------------- */

function createWindow() {
  const startHidden = process.argv.includes('--hidden') || data.settings.startMinimized;
  win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1100,
    minHeight: 680,
    frame: false,
    show: false,
    backgroundColor: '#0b0714',
    icon: ICON,
    title: APP_NAME,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(ROOT, 'src', 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    if (data.settings.consoleMode) win.setFullScreen(true);
    if (!startHidden || data.settings.consoleMode) win.show();
  });
  win.on('maximize', () => send('win:maximized', true));
  win.on('unmaximize', () => send('win:maximized', false));
  win.on('close', (e) => {
    pc?.closeOverlay();
    if (!quitting && video?.active()) {
      e.preventDefault();
      win.hide();
      return;
    }
    if (!quitting && data.settings.closeToTray) {
      e.preventDefault();
      win.hide();
      // La croix cache seulement Myrix : c'est le bon moment pour installer une mise à jour prête
      updates?.apply();
    }
  });
  // Les liens externes s'ouvrent dans le navigateur, pas dans le launcher
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function showWindow() {
  if (!win || quitting) return;
  updates?.open();
  if (quitting) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function createTray() {
  const img = nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip(APP_NAME);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Ouvrir ${APP_NAME}`, click: showWindow },
      { type: 'separator' },
      {
        label: 'Quitter',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on('click', showWindow);
}

/* ---------------- Notifications ---------------- */

function notify(title, body, { system = false } = {}) {
  const n = { id: Date.now() + Math.random(), title, body, time: Date.now(), read: false };
  data.notifications.unshift(n);
  data.notifications = data.notifications.slice(0, 60);
  store.save();
  send('notify', n);
  if (system && !data.settings.dnd && !pc?.quiet() && Notification.isSupported() && (!win || !win.isFocused())) {
    new Notification({ title, body, icon: ICON, silent: true }).show();
  }
}

// Petite bulle affichée par-dessus le jeu (capture prise, enregistrement…)
let toastWin = null;
function overlayToast(text) {
  const pos = data.settings.captureNotify;
  if (data.settings.dnd || pc?.quiet() || pos === 'off') return;
  const { workArea } = screen.getPrimaryDisplay();
  const w = 320;
  const h = 64;
  const m = 24;
  const x = pos.includes('left') ? workArea.x + m : workArea.x + workArea.width - w - m;
  const y = pos.includes('bottom') ? workArea.y + workArea.height - h - m : workArea.y + m;
  if (toastWin && !toastWin.isDestroyed()) toastWin.close();
  toastWin = new BrowserWindow({
    width: w,
    height: h,
    x,
    y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    show: false,
    webPreferences: { contextIsolation: true },
  });
  toastWin.setAlwaysOnTop(true, 'screen-saver');
  toastWin.setIgnoreMouseEvents(true);
  const accent = data.settings.accent;
  const safe = String(text).replace(/[<>&]/g, '');
  const html = `<html><body style="margin:0;font-family:Segoe UI,sans-serif;background:transparent">
    <div style="margin:4px;height:56px;border-radius:16px;background:rgba(14,10,24,.88);border:1px solid rgba(255,255,255,.12);
    display:flex;align-items:center;gap:12px;padding:0 16px;color:#fff;font-size:14px;font-weight:600;box-sizing:border-box">
    <span style="width:10px;height:10px;border-radius:50%;background:${accent};box-shadow:0 0 12px ${accent}"></span>${safe}</div></body></html>`;
  toastWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  toastWin.once('ready-to-show', () => toastWin.showInactive());
  const t = toastWin;
  setTimeout(() => !t.isDestroyed() && t.close(), 2600);
}

/* ---------------- Jeux ---------------- */

const fileUrl = (p) => (p && !/^(https?|file|data):/.test(p) ? pathToFileURL(p).href : p);

function publicGame(g) {
  const o = data.overrides[g.id] || {};
  const a = { ...g.art, ...art.gameBackdrop(g, o) };
  if (o.logo) a.logo = o.logo;
  delete a.coverFallbacks;
  delete a.fallback;
  delete a.cover;
  for (const k of ['hero', 'logo']) if (a[k]) a[k] = isWeb(a[k]) ? imgcache.local(a[k]) : fileUrl(a[k]);
  const tile = o.tile || g.art.tile;
  const heroSrc = tile || (o.hero && !/\.(webm|mp4)$/i.test(o.hero) ? o.hero : g.art.hero);
  a.branded = !!tile;
  a.tile = tile ? (isWeb(tile) ? imgcache.local(tile) : fileUrl(tile)) : null;
  a.thumb = heroSrc ? imgcache.thumbOf(isWeb(heroSrc) ? heroSrc : fileUrl(heroSrc), 1100) : null;
  const ownMs = data.sessions.filter((s) => s.gameId === g.id).reduce((t, s) => t + (s.end - s.start), 0);
  const lastOwn = data.sessions.filter((s) => s.gameId === g.id).reduce((t, s) => Math.max(t, s.end), 0);
  return {
    id: g.id,
    platform: g.platform,
    name: o.name || g.name,
    sizeBytes: g.sizeBytes,
    steamAppId: g.steamAppId || g.artAppId || null,
    ...clock.snapshot(g, data, ownMs),
    lastPlayed: Math.max(g.lastPlayed || 0, lastOwn),
    favorite: !!o.favorite,
    pc: profile(o.pc),
    collection: o.collection || '',
    music: o.music || null,
    hidden: !!o.hidden,
    art: a,
    canOpenFolder: !!g.installDir,
  };
}

const gameList = () => games.map(publicGame);

let lastAutoScan = 0;
async function autoRescan() {
  if (Date.now() - lastAutoScan < 30000) return;
  lastAutoScan = Date.now();
  const before = new Map(games.map((g) => [g.id, g.name]));
  const times = JSON.stringify(data.clocks);
  try {
    await scanGames();
  } catch {
    return;
  }
  const after = new Set(games.map((g) => g.id));
  const added = games.filter((g) => !before.has(g.id));
  const removed = [...before].filter(([id]) => !after.has(id));
  if (!added.length && !removed.length && times === JSON.stringify(data.clocks)) return;
  for (const g of added) notify('Nouveau jeu', `${g.name} a été ajouté à ta bibliothèque`);
  for (const [, name] of removed) notify('Jeu retiré', `${name} n'est plus installé`);
  send('games:updated', gameList());
}

async function scanGames() {
  games = await detectAll(data.customGames);
  // Mode démo pour tester l'interface sans Windows : MYRIX_DEMO=chemin/vers/demo.js
  if (!app.isPackaged && process.env.MYRIX_DEMO) games = require(process.env.MYRIX_DEMO)(data);
  for (const g of games) clock.syncClock(g, data, clock.localTime(data,g.id));
  store.save();
  detectedArt = Object.fromEntries(games.map((g) => [g.id, g.art || {}]));
  applyResolvedArt();
  enrichArt(); // en arrière-plan
  return gameList();
}

// Images officielles de chaque jeu, vérifiées une à une et gardées sur le disque.
// Ordre : fichiers de Steam sur le PC, catalogue Epic, boutique Steam, jaquettes éditeur (Twitch).
const isWeb = (u) => typeof u === 'string' && /^https:\/\//.test(u);
const ART_VERSION = 6;
let detectedArt = {};

function applyResolvedArt() {
  data.artResolved ||= {};
  for (const g of games) {
    const r = data.artResolved[g.id];
    g.art = r ? { hero: r.hero, logo: r.logo, tile: r.tile } : {};
  }
}

let enriching = null;
function enrichArt() {
  if (!enriching) {
    const snapshot = games.map((g) => g.id).join();
    enriching = resolveAllArt().finally(() => {
      enriching = null;
      if (snapshot !== games.map((g) => g.id).join()) enrichArt();
    });
  }
  return enriching;
}

async function resolveAllArt() {
  data.artResolved ||= {};
  const stale = (r) => !r || r.v !== ART_VERSION || !r.hero || Date.now() - r.t > 7 * 86400e3;
  const todo = games.filter((g) => {
    const cached = data.artResolved[g.id];
    const expected = art.officialArt(g.name).season;
    return stale(cached) || (expected && cached.hero !== expected);
  });
  if (!todo.length) return;

  // Jeux hors Steam : on cherche s'ils existent aussi sur Steam (mêmes images officielles)
  for (const g of todo) {
    if (g.platform !== 'steam' && !g.artAppId && !art.officialArt(g.name).hero) {
      const hit = await art.findSteamApp(g.name, data.artCache);
      if (hit?.exact) {
        g.artAppId = hit.id;
        g.artExact = hit.exact;
      }
    }
  }
  const ids = [...new Set(todo.map((g) => g.steamAppId || g.artAppId).filter(Boolean))];
  const steam = await art.steamArtBatch(ids, data.artCache);

  const resolveOne = async (g) => {
    const det = detectedArt[g.id] || {};
    const s = steam[g.steamAppId || g.artAppId] || { hero: [], logo: [], wide: [] };
    const off = art.officialArt(g.name);
    // minWidth : on refuse les images trop petites (elles seraient floues en plein écran)
    const pick = async (list, minWidth = 0) => {
      for (const u of list.filter(Boolean)) {
        const file = isWeb(u)
          ? await imgcache.download(u)
          : fs.existsSync(u.replace(/^file:\/\//, ''))
            ? u.replace(/^file:\/\//, '')
            : null;
        if (!file) continue;
        if (minWidth) {
          const { width } = nativeImage.createFromBuffer(fs.readFileSync(file)).getSize();
          if (!width || width < minWidth) continue;
        }
        return u;
      }
      return null;
    };
    // Fond plein écran : visuel horizontal officiel, du plus grand au plus petit
    const local = [det.hero].filter((u) => u && !isWeb(u));
    const launcherWeb = g.platform === 'steam' ? [] : [det.hero].filter(isWeb); // ex. catalogue Epic 2560x1440
    const heroList = [
      ...(off.hero || []),
      ...local,
      ...s.hero,
      ...launcherWeb,
      ...[det.hero].filter(isWeb),
      ...s.wide,
    ];
    const tilePromise = pick([...(off.tile || []), ...(s.tile || []), det.fallback, ...launcherWeb], 400);
    const [hero, tile] = await Promise.all([pick(heroList, 1280), tilePromise]);
    if (hero) {
      g.art.hero = hero;
      g.art.tile = tile;
    }
    const otherEdition = g.platform !== 'steam' && g.artExact === false;
    let logo = await pick([...(off.logo || []), det.logo, ...(otherEdition ? [] : s.logo)]);
    if (!logo) logo = await pick([await art.wikiLogo(g.name, data.artCache)]);
    const short = String(g.name).replace(/\s+(Legacy|Enhanced|Remastered)$/i, '');
    if (!logo && short !== g.name) logo = await pick([await art.wikiLogo(short, data.artCache)]);
    const prev = data.artResolved[g.id];
    // En cas de coupure réseau, on garde ce qu'on avait trouvé avant
    data.artResolved[g.id] = {
      v: ART_VERSION,
      t: Date.now(),
      ...chooseArt({ hero, logo, tile }, prev),
      choices: [
        ...new Set([...heroList, ...(off.tile || []), ...(s.tile || []), det.fallback].filter(Boolean)),
      ].slice(0, 14),
    };
    const r = data.artResolved[g.id];
    g.art = { hero: r.hero, logo: r.logo, tile: r.tile };
  };

  // 4 jeux à la fois, et l'interface est prévenue au fur et à mesure
  const queue = [...todo];
  let last = 0;
  const worker = async () => {
    for (let g; (g = queue.shift());) {
      await resolveOne(g).catch(() => {});
      if (Date.now() - last > 800) {
        last = Date.now();
        send('games:updated', gameList());
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  applyResolvedArt();
  store.save();
  send('games:updated', gameList());
}

async function launchGame(id) {
  const g = games.find((x) => x.id === id);
  if (!g) return false;
  const l = g.launch;
  if (rocketApi.isRocket(g) && rocketProfile.enabled()) {
    const result = await rocketProfile.launch(g);
    if (result.error) {
      const messages = {
        pending: 'Confirme le pseudo dans Bibliothèque → Comptes Epic avant de jouer.',
        auth: 'Reconnecte ton compte dans Bibliothèque → Comptes Epic.',
        install: 'Vérifie les fichiers de Rocket League dans Epic puis relance la détection.',
        running: 'Rocket League est déjà ouvert ou en cours de lancement.',
        busy: 'Une opération Epic est déjà en cours.',
        storage: 'Chiffrement Windows indisponible.'
      };
      notify('Rocket League', messages[result.error] || 'Connexion ou lancement impossible. Le compte du lanceur Epic reste inchangé.');
      return false;
    }
  } else if (l.type === 'url') {
    shell
      .openExternal(l.url + (data.settings.silentLaunch && l.silentParam ? l.silentParam : ''))
      .catch((e) => notify('Lancement impossible', e.message));
  } else if (/\.(lnk|url)$/i.test(l.path)) {
    shell.openPath(l.path).then((error) => {
      if (error) notify('Lancement impossible', error);
    });
  } else {
    const child = spawn(l.path, l.args || [], {
      cwd: l.cwd || path.dirname(l.path),
      detached: true,
      stdio: 'ignore',
    });
    child.on('error', (e) => notify('Lancement impossible', `${g.name} : ${e.message}`));
    child.unref();
  }
  notify('Lancement', `${publicGame(g).name} démarre…`);
  if (data.settings.minimizeOnLaunch && win)
    setTimeout(() => {
      if (win && !win.isDestroyed()) win.minimize();
    }, 1500);
  setTimeout(() => tracker?.tick(), 8000);
  return true;
}

/* ---------------- Captures ---------------- */

function gameRunningName() {
  const id = tracker?.runningIds()[0];
  const g = id && games.find((x) => x.id === id);
  return g ? publicGame(g).name : 'Bureau';
}

const fileSafe = (s) => s.replace(/[\\/:*?"<>|]+/g, '').trim() || 'Capture';
const stamp = () => new Date().toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-');

async function takeScreenshot(d = screen.getPrimaryDisplay()) {
  const size = {
    width: Math.round(d.size.width * d.scaleFactor),
    height: Math.round(d.size.height * d.scaleFactor),
  };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  const src = sources.find((s) => s.display_id === String(d.id)) || sources[0];
  if (!src) return null;
  const dir = captures.myrixFolders().image;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${fileSafe(gameRunningName())}_${stamp()}.png`);
  fs.writeFileSync(file, src.thumbnail.toPNG());
  overlayToast('Capture d’écran enregistrée');
  notify('Capture d’écran', path.basename(file));
  send('captures:changed');
  return file;
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  for (const [key, fn] of [
    [data.settings.overlayKey || 'Ctrl+Shift+Space', () => pc.overlay()],
    [data.settings.replayKey || 'F10', () => send('video:replay')],
  ]) {
    try {
      if (!globalShortcut.register(key, fn)) notify('Raccourci indisponible', key);
    } catch {}
  }
  const { screenshotKey, recordKey } = data.settings;
  try {
    if (screenshotKey && !globalShortcut.register(screenshotKey, () => takeScreenshot()))
      notify('Raccourci indisponible', screenshotKey);
  } catch {}
  try {
    if (recordKey && !globalShortcut.register(recordKey, () => send('record:toggle')))
      notify('Raccourci indisponible', recordKey);
  } catch {}
}

/* ---------------- Mises à jour ---------------- */

// Les nouvelles versions publiées dans les Releases GitHub s'installent toutes seules
let updates;
let update = { state: 'idle', version: null };
function setUpdate(patch) {
  update = { ...update, ...patch };
  send('update:state', update);
}
function checkUpdates() {
  if (updates) updates.check();
  else if (!app.isPackaged || preview) setUpdate({ state: 'dev' });
}
// Installation silencieuse (sans fenêtre d'installation), puis Myrix se relance
function installUpdateNow() {
  quitting = true;
  tracker?.stop();
  store.flush();
  relaunchAfterUpdate();
  autoUpdater.quitAndInstall(true, true);
}

// L'installateur relance normalement Myrix, mais pas toujours : on garde un petit
// relais caché qui attend la fin de l'installation et rouvre Myrix s'il ne tourne pas.
function relaunchAfterUpdate() {
  if (process.platform !== 'win32') return;
  const exe = process.execPath.replace(/'/g, "''");
  const script =
    "Start-Sleep 5; $t = 0; while ((Get-Process 'Myrix-Setup*' -EA 0) -and $t -lt 600) { Start-Sleep 1; $t++ }; " +
    `Start-Sleep 4; if (-not (Get-Process Myrix -EA 0)) { Start-Process '${exe}' }`;
  try {
    spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
  } catch {}
}

function setupUpdates() {
  const logFile = path.join(app.getPath('userData'), 'updater.log');
  const log =
    (lvl) =>
    (...a) => {
      try {
        fs.appendFileSync(logFile, `${new Date().toISOString()} ${lvl} ${a.map(String).join(' ')}\n`);
      } catch {}
    };
  autoUpdater.logger = { info: log('info'), warn: log('warn'), error: log('error'), debug: () => {} };
  updates = require('./updates')({
    updater: autoUpdater,
    busy: () => quitting || tracker?.busy || !!tracker?.runningIds().length || video?.busy(),
    install: installUpdateNow,
    publish: (patch) => {
      setUpdate(patch);
      if (patch.state === 'downloading' && patch.version)
        notify('Mise à jour', `Myrix ${patch.version} est en cours de téléchargement`);
      if (patch.state === 'ready')
        notify('Mise à jour prête', `Myrix ${patch.version} est prêt à être installé.`);
    },
  });
  updates.open();
  setInterval(checkUpdates, 30 * 60 * 1000);
}

/* ---------------- Stats système ---------------- */

let lastCpu = os.cpus();
function systemStats() {
  const now = os.cpus();
  let idle = 0;
  let total = 0;
  now.forEach((c, i) => {
    const p = lastCpu[i]?.times || c.times;
    const t = (x) => Object.values(x).reduce((a, b) => a + b, 0);
    idle += c.times.idle - p.idle;
    total += t(c.times) - t(p);
  });
  lastCpu = now;
  const mem = process.getSystemMemoryInfo();
  return {
    cpu: total ? Math.round(100 - (idle / total) * 100) : 0,
    cpuName: now[0]?.model?.trim(),
    cores: now.length,
    ramUsed: (mem.total - mem.free) * 1024,
    ramTotal: mem.total * 1024,
    uptime: os.uptime(),
  };
}

/* ---------------- Réglages ---------------- */

function applySettings(prev = {}) {
  const s = data.settings;
  if (
    process.platform === 'win32' &&
    app.isPackaged &&
    (prev.openAtLogin !== s.openAtLogin || prev.consoleMode !== s.consoleMode)
  ) {
    app.setLoginItemSettings({
      ...(preview ? { name: 'MyrixPreview05' } : {}),
      openAtLogin: s.openAtLogin,
      args: s.consoleMode ? [] : ['--hidden'],
    });
  }
  if (prev.pollSeconds !== s.pollSeconds) tracker?.start(s.pollSeconds);
  if (
    prev.overlayKey !== s.overlayKey ||
    prev.replayKey !== s.replayKey ||
    prev.screenshotKey !== s.screenshotKey ||
    prev.recordKey !== s.recordKey
  )
    registerShortcuts();
}

/* ---------------- IPC ---------------- */

function ipc() {
  const h = (ch, fn) => ipcMain.handle(ch, (_e, ...args) => fn(...args));

  video = require('./video')({ h, data, send, notify, captures, gameRunningName, fileSafe,overlayToast });
  h('art:choices', (id) =>
    (data.artResolved[id]?.choices || []).map((u) => ({
      src: isWeb(u) ? imgcache.local(u) : fileUrl(u),
      name: isWeb(u) ? new URL(u).hostname : 'PC',
    })),
  );
  h('art:set', (id, i, kind) => {
    const source = data.artResolved[id]?.choices?.[i];
    if (source && ['tile', 'hero'].includes(kind)) {
      (data.overrides[id] ||= {})[kind] = source;
      store.save();
    }
    return gameList();
  });
  h('art:refresh', async (id) => {
    if (enriching) await enriching;
    if (data.artResolved[id]) data.artResolved[id].t = 0;
    const g = games.find((x) => x.id === id);
    if (g?.steamAppId) delete data.artCache['assets:' + g.steamAppId];
    await enrichArt();
    return gameList();
  });
  h('state:get', () => ({
    settings: data.settings,
    profile: data.profile,
    sessions: data.sessions,
    notifications: data.notifications,
    games: gameList(),
    running: tracker?.runningIds() || [],
    version: app.getVersion(),
    platform: process.platform,
    captureDefaults: captures.defaultFolders(),
  }));

  h('apps:list', windowsApps.list);
  h('apps:launch', windowsApps.open);
  const helper = path.join(app.isPackaged ? process.resourcesPath : ROOT, 'native', 'epic-time', 'epic-time.exe');
  rocketProfile = rocketApi.create({
    file: path.join(app.getPath('userData'), 'rocket-session.bin'),
    safeStorage: require('electron').safeStorage, shell,
    run: request => require('./epic-time').invoke(helper, request),
    running: () => quitting || games.some(g => rocketApi.isRocket(g) && tracker?.runningIds().includes(g.id)),
    start: (exe, args) => new Promise((resolve, reject) => {
      const child = spawn(exe, args, {cwd:path.dirname(exe), detached:true, stdio:'ignore'});
      child.once('error', reject);
      child.once('spawn', () => { child.unref(); resolve(); });
    }),
  });
  h('epic:rocket', (action, value) => rocketProfile.manage(action, value));
  epicTime = require('./epic-time').create({
    file: path.join(app.getPath('userData'), 'epic-time.bin'),
    exe: path.join(app.isPackaged ? process.resourcesPath : ROOT, 'native', 'epic-time', 'epic-time.exe'),
    safeStorage: require('electron').safeStorage, shell, data, games: () => games.filter(g => !rocketProfile.enabled() || !rocketApi.isRocket(g)),
    running: () => tracker?.runningIds() || [], save: store.save,
    changed: () => send('games:updated', gameList()),
  });
  h('epic:time', (action, value) => epicTime(action, value));
  h('games:time', (id,minutes) => {
    if (!games.some(g=>g.id===id)) throw Error('Jeu inconnu');
    clock.setTime(data,id,minutes);
    store.save();
    return gameList();
  });
  h('games:scan', scanGames);
  h('games:launch', async (id) => {
    const name = games.find((g) => g.id === id)?.name || '';
    const rocket = /^rocket\s*league\b/i.test(name) || id === 'steam:252950';
    if ((await pc.preparePad(id, rocket)) === false) return false;
    return !quitting && launchGame(id);
  });
  h('games:override', (id, patch) => {
    data.overrides[id] = { ...(data.overrides[id] || {}), ...patch };
    store.save();
    return gameList();
  });
  h('games:pickImage', async (id, kind) => {
    if (!['hero', 'logo', 'tile'].includes(kind)) return null;
    const r = await dialog.showOpenDialog(win, {
      title: 'Choisir une image',
      properties: ['openFile'],
      filters: [
        { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] },
        { name: 'Vidéos', extensions: ['mp4', 'webm'] },
      ],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    if (kind !== 'hero' && /\.(webm|mp4)$/i.test(r.filePaths[0])) return null;
    data.overrides[id] = { ...(data.overrides[id] || {}), [kind]: r.filePaths[0] };
    store.save();
    return gameList();
  });
  h('games:resetImages', (id) => {
    const o = data.overrides[id] || {};
    delete o.frame;
    delete o.cover;
    delete o.tile;
    delete o.hero;
    delete o.logo;
    store.save();
    return gameList();
  });
  h('games:addCustom', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Ajouter un jeu',
      properties: ['openFile'],
      filters: [{ name: 'Programmes', extensions: ['exe', 'lnk', 'url', 'bat'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const p = r.filePaths[0];
    data.customGames.push({
      id: `custom:${Date.now()}`,
      name: path.basename(p, path.extname(p)),
      launch: { type: 'exe', path: p, args: [], cwd: path.dirname(p) },
    });
    store.save();
    return scanGames();
  });
  h('games:removeCustom', (id) => {
    data.customGames = data.customGames.filter((g) => g.id !== id);
    store.save();
    return scanGames();
  });
  h('games:openFolder', (id) => {
    const g = games.find((x) => x.id === id);
    if (g?.installDir) shell.openPath(g.installDir);
  });
  h('games:description', async (id, lang) => {
    const g = games.find((x) => x.id === id);
    const appid = g?.steamAppId || g?.artAppId;
    if (!appid) return null;
    const d = await art.getDescription(appid, lang, data.descCache);
    store.save();
    return d;
  });

  h('settings:set', (patch) => {
    const prev = { ...data.settings };
    if ('overlayKey' in patch && patch.overlayKey !== prev.overlayKey) {
      // Reserve the new combination before releasing the working shortcut.
      const key = patch.overlayKey;
      if (typeof key !== 'string' || !key || key.length > 64 ||
          !globalShortcut.register(key, () => pc.overlay())) throw Error('Raccourci indisponible');
      globalShortcut.unregister(key);
    }
    Object.assign(data.settings, patch);
    if (patch.stickProfiles || 'stickAuto' in patch) pc.syncPad();
    if ((prev.eqSystem || data.settings.eqSystem) && ['eq', 'eqCustom', 'eqSystem','eqEnabled'].some((k) => k in patch)) {
      try {
        if(patch.eqSystem===true&&!pc.eqState().linked)throw Error('Profil non relié');
        pc.eqFile();
      } catch {
        Object.assign(data.settings, prev);
        throw Error('Impossible de mettre à jour le profil Equalizer APO.');
      }
    }
    store.save();
    applySettings(prev);
    return data.settings;
  });
  h('profile:set', (patch) => {
    Object.assign(data.profile, patch);
    store.save();
    return data.profile;
  });
  h('profile:pickAvatar', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Photo de profil',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const img = nativeImage.createFromPath(r.filePaths[0]).resize({ width: 160 });
    data.profile.avatar = img.toDataURL();
    store.save();
    return data.profile;
  });
  h('settings:pickBackground', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Image de fond',
      properties: ['openFile'],
      filters: [{ name: 'Images et vidéos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    data.settings.customBackground = fileUrl(r.filePaths[0]);
    data.settings.background = 'custom';
    store.save();
    return data.settings;
  });

  h('notifications:read', () => {
    data.notifications.forEach((n) => (n.read = true));
    store.save();
  });
  h('notifications:clear', () => {
    data.notifications = [];
    store.save();
  });

  h('captures:list', () => {
    const r = captures.scan(data.settings.captureFolders);
    return { folders: r.folders, items: r.items.map((i) => ({ ...i, url: fileUrl(i.path) })) };
  });
  h('captures:open', (p) => shell.openPath(p));
  h('captures:reveal', (p) => shell.showItemInFolder(p));
  h('captures:trash', async (p) => {
    await shell.trashItem(p);
    return true;
  });
  h('captures:openFolder', () => {
    const d = captures.myrixFolders().video;
    fs.mkdirSync(d, { recursive: true });
    shell.openPath(d);
  });
  h('captures:addFolder', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return data.settings;
    data.settings.captureFolders = [...new Set([...data.settings.captureFolders, r.filePaths[0]])];
    store.save();
    return data.settings;
  });
  h('captures:removeFolder', (p) => {
    data.settings.captureFolders = data.settings.captureFolders.filter((f) => f !== p);
    store.save();
    return data.settings;
  });
  h('captures:screenshot', () => takeScreenshot());
  h('captures:recordState', (on,replay) => {
    if(replay)return overlayToast(on?'Clips prêts · '+data.settings.replayKey:'Clips en pause');
    overlayToast(on ? 'Enregistrement démarré' : 'Enregistrement terminé');
  });
  h('sys:stats', systemStats);
  h('update:get', () => update);
  h('update:check', () => checkUpdates());
  h('update:install', () => {
    if (!updates?.apply() && !quitting) notify('Mise à jour différée', 'Termine ta partie, ta capture ou ton export puis rouvre Myrix.');
  });

  h('win:minimize', () => win.minimize());
  h('win:maximize', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
  h('win:close', () => win.close());
  h('win:quit', () => {
    quitting = true;
    app.quit();
  });
  h('app:openExternal', (url) => /^https?:/.test(url) && shell.openExternal(url));
}

/* ---------------- Démarrage ---------------- */

app.whenReady().then(async () => {
  imgcache.init();
  // Enregistrement de l'écran : on donne l'écran principal + le son du PC
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, cb) => {
    const src = await video.pick().catch(() => null);
    cb(
      src
        ? { video: src, audio: _req.audioRequested && process.platform === 'win32' ? 'loopback' : undefined }
        : {},
    );
  });

  ipc();
  createWindow();
  pc = require('./pc')({
    h: (ch, fn) => ipcMain.handle(ch, (_e, ...args) => fn(...args)),
    data,
    store,
    win,
    video,
    takeScreenshot,
    stats: systemStats,
    send,
    notify,
    getGames: () => games,
  });
  createTray();

  tracker = new Tracker({
    getGames: () => games,
    store,
    onStart: (id, exe) => {
      pc.start(id, exe);
      const g = games.find((x) => x.id === id);
      send('state:running', tracker.runningIds());
      if (g) notify('En jeu', `${publicGame(g).name} est lancé`);
    },
    onStop: (id, ms) => {
      pc.stop(id);
      if (id.startsWith('epic:')) setTimeout(() => { if (!quitting) void epicTime('auto'); }, 60000).unref();
      send('pc:sessions', data.sessions);
      const g = games.find((x) => x.id === id);
      send('state:running', tracker.runningIds());
      send('games:updated', gameList());
      if (g) {
        const m = Math.round(ms / 60000);
        const txt = m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
        notify('Session terminée', `${publicGame(g).name} · ${txt}`, { system: true });
      }
    },
  });

  await scanGames();
  if (!data.welcomed) {
    data.welcomed = true;
    notify(
      'Bienvenue',
      `${games.length} jeu${games.length > 1 ? 'x' : ''} détecté${games.length > 1 ? 's' : ''} sur ton PC`,
    );
  }
  send('games:updated', gameList());
  tracker.start(data.settings.pollSeconds);
  void epicTime('auto');
  setInterval(() => { if (!quitting) void epicTime('auto'); }, 3600000).unref();
  registerShortcuts();
  if (app.isPackaged && !preview) setupUpdates();
  else setUpdate({ state: 'dev' });
  // Jeux installés ou désinstallés : la bibliothèque se met à jour toute seule
  setInterval(autoRescan, 2 * 60 * 1000);
  win?.on('focus', () => autoRescan());

  applySettings({
    ...data.settings,
    pollSeconds: data.settings.pollSeconds,
    screenshotKey: data.settings.screenshotKey,
    recordKey: data.settings.recordKey,
  });
});

let cleaned = false,
  cleaning = false;
app.on('before-quit', (event) => {
  if (!cleaned && pc) {
    event.preventDefault();
    if (cleaning) return;
    cleaning = true;
    quitting = true;
    Promise.allSettled([pc.shutdown(), video.finish()]).finally(() => {
      cleaned = true;
      app.quit();
    });
    return;
  }
  quitting = true;
  tracker?.stop();
  store.flush();
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && quitting) app.quit();
});
