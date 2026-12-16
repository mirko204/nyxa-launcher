// Surveille les processus Windows pour savoir quel jeu tourne et compter le temps de jeu.
const { execFile } = require('child_process');
const path = require('path');

const PS =
  '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);Get-Process | Where-Object { $_.Path } | ForEach-Object { $_.Path }';

function runningPaths() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', PS],
      { windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) =>
        resolve(
          err
            ? null
            : stdout
                .split(/\r?\n/)
                .map((s) => s.trim().toLowerCase())
                .filter(Boolean),
        ),
    );
  });
}

class Tracker {
  constructor({ getGames, store, onStart, onStop }) {
    this.getGames = getGames;
    this.store = store;
    this.onStart = onStart;
    this.onStop = onStop;
    this.active = new Map(); // gameId -> index de la session dans store.sessions
    this.timer = null;
    this.busy = false;
  }

  start(seconds) {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), Math.max(5, seconds) * 1000);
    this.tick();
  }

  stop() {
    clearInterval(this.timer);
    const now = Date.now();
    for (const idx of this.active.values()) this.store.get().sessions[idx].end = now;
    this.active.clear();
    this.store.save();
  }

  runningIds() {
    return [...this.active.keys()];
  }

  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const procs = await runningPaths();
      if (!procs) return;
      const now = Date.now();
      const data = this.store.get();
      const running = new Set(),
        targets = new Map();
      for (const g of this.getGames()) {
        if (!g.installDir) continue;
        if (g.platform === 'custom' && g.launch?.path?.toLowerCase().endsWith('.exe')) {
          if (procs.includes(g.launch.path.toLowerCase())) {
            running.add(g.id);
            targets.set(g.id, g.launch.path);
          }
          continue;
        }
        const dir =
          path
            .normalize(g.installDir)
            .toLowerCase()
            .replace(/[\\/]+$/, '') + path.sep;
        const matches = procs.filter(
          (p) => p.startsWith(dir) && !/crashreport|webhelper|unins\d+\.exe|crashpad/i.test(p),
        );
        if (matches.length) {
          running.add(g.id);
          targets.set(g.id, matches.find((x) => !/launcher|helper/i.test(path.basename(x))) || matches[0]);
        }
      }
      for (const id of running) {
        if (this.active.has(id)) {
          data.sessions[this.active.get(id)].end = now;
        } else {
          data.sessions.push({ gameId: id, start: now, end: now });
          this.active.set(id, data.sessions.length - 1);
          this.onStart?.(id, targets.get(id));
        }
      }
      for (const [id, idx] of [...this.active]) {
        if (running.has(id)) continue;
        this.active.delete(id);
        this.store.save();
        const s = data.sessions[idx];
        s.end = now;
        this.onStop?.(id, s.end - s.start);
      }
      if (running.size || this.active.size) this.store.save();
    } finally {
      this.busy = false;
    }
  }
}

module.exports = { Tracker };
