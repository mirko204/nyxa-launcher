// Seule une ouverture explicite ou un démarrage autorise le redémarrage immédiat.
// Une vérification périodique prépare la prochaine ouverture sans couper la session.
module.exports = function createUpdates({ updater, publish, busy, install, now = Date.now }) {
  let state = 'idle',
    installing = false,
    deadline = -1;
  function set(next, details = {}) {
    state = next;
    publish({ state, ...details });
  }
  function apply() {
    if (state !== 'ready' || installing || busy()) return false;
    installing = true;
    install();
    return true;
  }
  function failed() {
    if (installing) installing = false;
    else if (state === 'ready') return;
    deadline = -1;
    set('error');
  }
  function check() {
    if (installing || ['checking', 'downloading', 'ready'].includes(state)) return;
    set('checking');
    updater.checkForUpdates().catch(failed);
  }
  function open() {
    if (installing) return;
    deadline = now() + 60000;
    if (state === 'ready') apply();
    else check();
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('update-available', (i) => set('downloading', { version: i.version, percent: 0 }));
  updater.on('update-not-available', () => {
    deadline = -1;
    set('latest');
  });
  updater.on('download-progress', (p) => set('downloading', { percent: Math.round(p.percent) }));
  updater.on('update-downloaded', (i) => {
    set('ready', { version: i.version });
    if (now() <= deadline) apply();
    deadline = -1;
  });
  updater.on('error', failed);
  return { open, check, apply };
};
