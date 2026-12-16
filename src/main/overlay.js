const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('node:path');
const si = require('systeminformation');

function cleanLayout(raw) {
  const clean = {};
  for (const id of ['sound', 'metrics', 'clips', 'music']) {
    const item = raw?.[id];
    if (!item) continue;
    clean[id] = { hidden: item.hidden === true };
    for (const k of ['x', 'y', 'w', 'h'])
      if (Number.isFinite(item[k])) clean[id][k] = Math.min(16384, Math.max(0, Math.round(item[k])));
  }
  return clean;
}

module.exports = ({
  data,
  store,
  stats,
  frames,
  mixer,
  peaks,
  spotify,
  media,
  send,
  video,
  takeScreenshot,
  notify,
}) => {
  let panel,
    display,
    sensors,
    pending,
    feedback,
    last = 0,
    lastAction = 0;
  function refreshSensors() {
    if (pending || Date.now() - last < 6000) return;
    last = Date.now();
    pending = Promise.all([si.cpuTemperature().catch(() => null), si.graphics().catch(() => null)])
      .then(([cpu, graphics]) => {
        const gpu = graphics?.controllers?.find((c) => c.temperatureGpu > 0) || graphics?.controllers?.[0];
        sensors = { cpuTemp: cpu?.main, gpuTemp: gpu?.temperatureGpu, gpu: gpu?.utilizationGpu };
      })
      .finally(() => {
        pending = null;
      });
  }
  function close() {
    if (panel && !panel.isDestroyed()) panel.destroy();
    panel = null;
  }
  function toggle() {
    if (panel) return close();
    display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const bounds = display.bounds;
    feedback = null;
    const w = (panel = new BrowserWindow({
      ...bounds,
      show: false,
      frame: false,
      transparent: true,
      hasShadow: false,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      alwaysOnTop: true,
      fullscreenable: false,
      webPreferences: {
        preload: path.join(__dirname, 'overlay-preload.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    }));
    w.setMenu(null);
    w.setAlwaysOnTop(true, 'screen-saver');
    w.setContentProtection(true);
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.on('render-process-gone', () => {
      if (panel === w) close();
    });
    w.once('closed', () => {
      if (panel === w) panel = null;
    });
    w.once('ready-to-show', () => {
      if (panel === w) {
        w.show();
        w.focus();
      }
    });
    w.loadFile(path.join(__dirname, '../renderer/overlay.html')).catch(() => {
      if (panel === w) {
        close();
        notify('Overlay', 'Impossible d’ouvrir les commandes en jeu.');
      }
    });
  }
  ipcMain.handle('overlay:run', async (event, action, arg) => {
    if (!panel || event.sender !== panel.webContents) throw Error('Fenêtre non autorisée');
    const s = data.settings;
    const current = video?.status?.();
    switch (action) {
      case 'state':
        return {
          layout: cleanLayout(data.overlayLayout),
          accent: s.accent,
          shortcut: s.overlayKey,
          fpsEnabled: !!s.fpsMonitor,
        };
      case 'layout':
        data.overlayLayout = cleanLayout(arg);
        store.save();
        return;
      case 'pulse': {
        if (arg === true) refreshSensors();
        const issue = feedback;
        feedback = null;
        return { ...stats(), ...sensors, fps: frames()?.fps, record: current, issue };
      }
      case 'peaks':
        return peaks();
      case 'mixer':
        return mixer(arg);
      case 'spotify':
        if (!['now', 'play', 'pause', 'next', 'previous'].includes(arg)) throw Error('Commande inconnue');
        if (!(await spotify({ action: 'info' })).connected) return null;
        return spotify({ action: arg });
      case 'media':
        if (!['play', 'previous', 'next'].includes(arg)) throw Error('Commande inconnue');
        await media({ key: arg });
        return;
      case 'shot': {
        const target = display;
        close();
        setTimeout(() => takeScreenshot(target).catch(() => notify('Capture', 'Capture impossible')), 220);
        return;
      }
      case 'save':
        await video.saveReplay();
        return;
      case 'replay':
      case 'record':
      case 'stop':
        if (Date.now() - lastAction < 800 || Boolean(current) !== (action === 'stop') || current?.ending)
          throw Error('Capture en cours de changement');
        lastAction = Date.now();
        send('record:toggle', action === 'replay');
        return;
      case 'close':
        close();
        return;
      default:
        throw Error('Commande inconnue');
    }
  });
  return {
    toggle,
    close,
    error(text) {
      if (panel) feedback = String(text).slice(0, 200);
    },
    destroy() {
      close();
      ipcMain.removeHandler('overlay:run');
    },
  };
};
