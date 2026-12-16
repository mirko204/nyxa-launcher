const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULTS = {
  settings: {
    language: 'fr',
    accent: '#a855f7',
    background: 'game', // 'game' | 'deep' | 'custom'
    customBackground: null,
    blur: 28,
    dim: 72,
    showAvatar: true,
    animatedHome: true,
    reduceMotion: false,
    sort: 'recent', // 'recent' | 'time' | 'az' | 'size'
    hideNeverPlayed: false,
    silentLaunch: true,
    minimizeOnLaunch: true,
    pollSeconds: 15,
    openAtLogin: false,
    startMinimized: false,
    closeToTray: true,
    captureFolders: [],
    screenshotKey: 'F8',
    recordKey: 'F9',
    captureNotify: 'top-right',
    captureSound: true,
    steamGridDbKey: '',
    disableGpu: false,
    overlayKey: 'Ctrl+Shift+Space',
    replayKey: 'F10',
    consoleMode: false,
    dnd: false,
    quality: 1080,
    fps: 60,
    bitrate: 12,
    autoReplay: true,
    replayDuration: 30,
    recordSystem: true,
    recordMic: false,
    recordFilter: true,
    recordApp: '',
    recordChat: false,
    recordChatGain: 100,
    recordMicGain: 100,
    recordSystemGain: 100,
    eq: 'flat',
    eqCustom: Array(10).fill(0),
    eqSystem: false,
    eqEnabled: true,
    gridMode: 'normal',
    musicLevel: 20,
    stickZone: 10,
    stickBits: 0,
    stickExclusive: true,
    stickAuto: true,
    stickProfiles: {},
    stickCurve: 1,
    gamepad: true,
    glass: 75,
  },
  profile: { name: 'Joueur', avatar: null },
  overrides: {}, // id -> { favorite, hidden, cover, hero, logo, name }
  customGames: [], // jeux ajoutés à la main
  sessions: [], // { gameId, start, end }
  notifications: [], // { id, title, body, time, read }
  artResolved: {}, // images vérifiées pour chaque jeu
  artCache: {}, // nom normalisé -> appid Steam (ou null)
  descCache: {}, // appid -> description courte
};

let data = null;
let file = null;
let timer = null;

function load() {
  file = path.join(app.getPath('userData'), 'myrix-data.json');
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    data = { ...structuredClone(DEFAULTS), ...raw };
    data.settings = { ...DEFAULTS.settings, ...(raw.settings || {}) };
    data.profile = { ...DEFAULTS.profile, ...(raw.profile || {}) };
  } catch {
    data = structuredClone(DEFAULTS);
  }
  return data;
}

function get() {
  return data || load();
}

// Écriture groupée : on évite d'écrire le fichier dix fois par seconde
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 300);
}

function flush() {
  clearTimeout(timer);
  if (!data) return;
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

module.exports = { load, get, save, flush, DEFAULTS };
