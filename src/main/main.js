const { app, BrowserWindow, ipcMain, shell, dialog, Tray, Menu, nativeImage, globalShortcut, desktopCapturer, session, screen, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const store = require('./store');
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
if (process.platform === 'win32') app.setAppUserModelId('com.mirko.myrix');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

const data = store.load();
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
  win.loadFile(path.join(ROOT, 'src', 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    if (!startHidden) win.show();
  });
  win.on('maximize', () => send('win:maximized', true));
  win.on('unmaximize', () => send('win:maximized', false));
  win.on('close', (e) => {
    if (!quitting && data.settings.closeToTray) {
      e.preventDefault();
      win.hide();
      // La croix cache seulement Myrix : c'est le bon moment pour installer une mise à jour prête
      if (update.state === 'ready' && !tracker?.runningIds().length) installUpdateNow();
    }
  });
  // Les liens externes s'ouvrent dans le navigateur, pas dans le launcher
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function showWindow() {
  if (!win) return;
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
    ])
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
  if (system && Notification.isSupported() && (!win || !win.isFocused())) {
    new Notification({ title, body, icon: ICON, silent: true }).show();
  }
}

// Petite bulle affichée par-dessus le jeu (capture prise, enregistrement…)
let toastWin = null;
function overlayToast(text) {
  const pos = data.settings.captureNotify;
  if (pos === 'off') return;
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
  const a = { ...g.art };
  for (const k of ['hero', 'logo']) if (o[k]) a[k] = o[k];
  if (o.hero) a.heroHasLogo = false;
  delete a.coverFallbacks;
  delete a.fallback;
  delete a.cover;
  for (const k of ['hero', 'logo']) if (a[k]) a[k] = isWeb(a[k]) ? imgcache.local(a[k]) : fileUrl(a[k]);
  const heroSrc = o.hero || g.art.hero;
  a.thumb = heroSrc ? imgcache.thumbOf(isWeb(heroSrc) ? heroSrc : fileUrl(heroSrc), 1100) : null;
  const ownMs = data.sessions.filter((s) => s.gameId === g.id).reduce((t, s) => t + (s.end - s.start), 0);
  const lastOwn = data.sessions.filter((s) => s.gameId === g.id).reduce((t, s) => Math.max(t, s.end), 0);
  return {
    id: g.id,
    platform: g.platform,
    name: o.name || g.name,
    sizeBytes: g.sizeBytes,
    steamAppId: g.steamAppId || g.artAppId || null,
    // Steam compte déjà le temps de jeu : on prend le plus grand des deux pour ne pas compter deux fois
    playMs: Math.max(ownMs, (g.importedMinutes || 0) * 60000),
    lastPlayed: Math.max(g.lastPlayed || 0, lastOwn),
    favorite: !!o.favorite,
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
  try {
    await scanGames();
  } catch {
    return;
  }
  const after = new Set(games.map((g) => g.id));
  const added = games.filter((g) => !before.has(g.id));
  const removed = [...before].filter(([id]) => !after.has(id));
  if (!added.length && !removed.length) return;
  for (const g of added) notify('Nouveau jeu', `${g.name} a été ajouté à ta bibliothèque`);
  for (const [, name] of removed) notify('Jeu retiré', `${name} n'est plus installé`);
  send('games:updated', gameList());
}

async function scanGames() {
  games = await detectAll(data.customGames);
  // Mode démo pour tester l'interface sans Windows : MYRIX_DEMO=chemin/vers/demo.js
  if (process.env.MYRIX_DEMO) games = require(process.env.MYRIX_DEMO)(data);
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
    g.art = r && r.v === ART_VERSION ? { hero: r.hero, logo: r.logo, heroHasLogo: r.heroHasLogo } : {};
  }
}

let enriching = null;
function enrichArt() {
  if (!enriching) enriching = resolveAllArt().finally(() => (enriching = null));
  return enriching;
}

async function resolveAllArt() {
  data.artResolved ||= {};
  const stale = (r) => !r || r.v !== ART_VERSION || !r.hero || Date.now() - r.t > 7 * 86400e3;
  const todo = games.filter((g) => stale(data.artResolved[g.id]));
  if (!todo.length) return;

  // Jeux hors Steam : on cherche s'ils existent aussi sur Steam (mêmes images officielles)
  for (const g of todo) {
    if (g.platform !== 'steam' && !g.artAppId) {
      const hit = await art.findSteamApp(g.name, data.artCache);
      if (hit) {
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
        const file = isWeb(u) ? await imgcache.download(u) : fs.existsSync(u.replace(/^file:\/\//, '')) ? u.replace(/^file:\/\//, '') : null;
        if (!file) continue;
        if (minWidth) {
          const { width } = nativeImage.createFromBuffer(fs.readFileSync(file)).getSize();
          if (width && width < minWidth) continue;
        }
        return u;
      }
      return null;
    };
    // Fond plein écran : visuel horizontal officiel, du plus grand au plus petit
    const local = [det.hero].filter((u) => u && !isWeb(u));
    const launcherWeb = g.platform === 'steam' ? [] : [det.hero].filter(isWeb); // ex. catalogue Epic 2560x1440
    const heroList = [...launcherWeb, ...(off.hero || []), ...s.hero, ...local, ...[det.hero].filter(isWeb), ...s.wide];
    const hero = await pick(heroList, 1280);
    const heroHasLogo = !!hero && ((hero === det.hero && !!det.heroHasLogo) || (!!off.heroHasLogo && (off.hero || []).includes(hero)));
    const otherEdition = g.platform !== 'steam' && g.artExact === false;
    let logo = await pick([...(off.logo || []), det.logo, ...(otherEdition ? [] : s.logo)]);
    if (!logo) logo = await pick([await art.wikiLogo(g.name, data.artCache)]);
    const short = String(g.name).replace(/\s+(Legacy|Enhanced|Remastered)$/i, '');
    if (!logo && short !== g.name) logo = await pick([await art.wikiLogo(short, data.artCache)]);
    const prev = data.artResolved[g.id];
    // En cas de coupure réseau, on garde ce qu'on avait trouvé avant
    data.artResolved[g.id] = hero || logo || !prev ? { v: ART_VERSION, t: Date.now(), hero, logo, heroHasLogo } : { ...prev, t: Date.now() };
    const r = data.artResolved[g.id];
    g.art = { hero: r.hero, logo: r.logo, heroHasLogo: r.heroHasLogo };
  };

  // 4 jeux à la fois, et l'interface est prévenue au fur et à mesure
  const queue = [...todo];
  let last = 0;
  const worker = async () => {
    for (let g; (g = queue.shift()); ) {
      await resolveOne(g).catch(() => {});
      if (Date.now() - last > 800) {
        last = Date.now();
        send('games:updated', gameList());
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  store.save();
  send('games:updated', gameList());
}

function launchGame(id) {
  const g = games.find((x) => x.id === id);
  if (!g) return false;
  const l = g.launch;
  if (l.type === 'url') {
    shell.openExternal(l.url + (data.settings.silentLaunch && l.silentParam ? l.silentParam : ''));
  } else {
    const child = spawn(l.path, l.args || [], { cwd: l.cwd || path.dirname(l.path), detached: true, stdio: 'ignore' });
    child.on('error', (e) => notify('Lancement impossible', `${g.name} : ${e.message}`));
    child.unref();
  }
  notify('Lancement', `${publicGame(g).name} démarre…`);
  if (data.settings.minimizeOnLaunch && win) setTimeout(() => win.minimize(), 1500);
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

async function takeScreenshot() {
  const d = screen.getPrimaryDisplay();
  const size = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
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
  const { screenshotKey, recordKey } = data.settings;
  try {
    if (screenshotKey) globalShortcut.register(screenshotKey, () => takeScreenshot());
  } catch {}
  try {
    if (recordKey) globalShortcut.register(recordKey, () => send('record:toggle'));
  } catch {}
}

/* ---------------- Mises à jour ---------------- */

// Les nouvelles versions publiées dans les Releases GitHub s'installent toutes seules
let update = { state: 'idle', version: null };
function setUpdate(patch) {
  update = { ...update, ...patch };
  send('update:state', update);
}
function checkUpdates() {
  if (!app.isPackaged) return setUpdate({ state: 'dev' });
  setUpdate({ state: 'checking' });
  autoUpdater.checkForUpdates().catch(() => setUpdate({ state: 'error' }));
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
      detached: true, stdio: 'ignore', windowsHide: true,
    }).unref();
  } catch {}
}

// La 0.2.7 a pu s'installer dans un second dossier (Programs\myrix-launcher).
// Une fois Myrix lancé depuis son vrai dossier, on retire cette copie en trop.
function removeStaleInstall() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const programs = path.join(process.env.LOCALAPPDATA || '', 'Programs');
  const stale = path.join(programs, 'myrix-launcher');
  if (path.dirname(process.execPath).toLowerCase() === stale.toLowerCase()) return;
  setTimeout(() => {
    fs.promises.rm(stale, { recursive: true, force: true }).catch(() => {});
  }, 20000);
}

function setupUpdates() {
  const logFile = path.join(app.getPath('userData'), 'updater.log');
  const log = (lvl) => (...a) => {
    try { fs.appendFileSync(logFile, `${new Date().toISOString()} ${lvl} ${a.map(String).join(' ')}\n`); } catch {}
  };
  autoUpdater.logger = { info: log('info'), warn: log('warn'), error: log('error'), debug: () => {} };
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (i) => {
    setUpdate({ state: 'downloading', version: i.version });
    notify('Mise à jour', `Myrix ${i.version} est en cours de téléchargement`);
  });
  autoUpdater.on('update-not-available', () => setUpdate({ state: 'latest' }));
  autoUpdater.on('download-progress', (p) => setUpdate({ state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => {
    setUpdate({ state: 'ready', version: i.version });
    notify('Mise à jour prête', `Myrix ${i.version} s’installera quand tu fermeras Myrix`, { system: true });
  });
  autoUpdater.on('error', () => setUpdate({ state: 'error' }));
  checkUpdates();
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
  if (app.isPackaged && prev.openAtLogin !== s.openAtLogin) {
    app.setLoginItemSettings({ openAtLogin: s.openAtLogin, args: ['--hidden'] });
  }
  if (prev.pollSeconds !== s.pollSeconds) tracker?.start(s.pollSeconds);
  if (prev.screenshotKey !== s.screenshotKey || prev.recordKey !== s.recordKey) registerShortcuts();
}

/* ---------------- IPC ---------------- */

function ipc() {
  const h = (ch, fn) => ipcMain.handle(ch, (_e, ...args) => fn(...args));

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

  h('games:scan', scanGames);
  h('games:launch', launchGame);
  h('games:override', (id, patch) => {
    data.overrides[id] = { ...(data.overrides[id] || {}), ...patch };
    store.save();
    return gameList();
  });
  h('games:pickImage', async (id, kind) => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Choisir une image',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }, { name: 'Vidéos', extensions: ['mp4', 'webm'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    data.overrides[id] = { ...(data.overrides[id] || {}), [kind]: r.filePaths[0] };
    store.save();
    return gameList();
  });
  h('games:resetImages', (id) => {
    const o = data.overrides[id] || {};
    delete o.cover;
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
    Object.assign(data.settings, patch);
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
  h('captures:recordState', (on) => {
    overlayToast(on ? 'Enregistrement démarré' : 'Enregistrement terminé');
  });
  h('captures:saveRecording', (buf) => {
    const dir = captures.myrixFolders().video;
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${fileSafe(gameRunningName())}_${stamp()}.webm`);
    fs.writeFileSync(file, Buffer.from(buf));
    notify('Clip enregistré', path.basename(file));
    send('captures:changed');
    return file;
  });

  h('sys:stats', systemStats);
  h('update:get', () => update);
  h('update:check', () => checkUpdates());
  h('update:install', () => installUpdateNow());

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
    const sources = await desktopCapturer.getSources({ types: ['screen'] });
    cb({ video: sources[0], audio: process.platform === 'win32' ? 'loopback' : undefined });
  });

  ipc();
  createWindow();
  createTray();

  tracker = new Tracker({
    getGames: () => games,
    store,
    onStart: (id) => {
      const g = games.find((x) => x.id === id);
      send('state:running', tracker.runningIds());
      if (g) notify('En jeu', `${publicGame(g).name} est lancé`);
    },
    onStop: (id, ms) => {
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
    notify('Bienvenue', `${games.length} jeu${games.length > 1 ? 'x' : ''} détecté${games.length > 1 ? 's' : ''} sur ton PC`);
  }
  send('games:updated', gameList());
  tracker.start(data.settings.pollSeconds);
  registerShortcuts();
  setupUpdates();
  // Jeux installés ou désinstallés : la bibliothèque se met à jour toute seule
  setInterval(autoRescan, 2 * 60 * 1000);
  win?.on('focus', () => autoRescan());
  removeStaleInstall();
  applySettings({ pollSeconds: data.settings.pollSeconds, screenshotKey: data.settings.screenshotKey, recordKey: data.settings.recordKey });
});

app.on('before-quit', () => {
  quitting = true;
  tracker?.stop();
  store.flush();
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && quitting) app.quit();
});
