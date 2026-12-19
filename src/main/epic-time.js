const fs = require('node:fs');
const { execFile } = require('node:child_process');
const clock = require('./playtime');

function invoke(exe, request) {
  return new Promise((resolve) => {
    const fallback = { error: 'offline' };
    const child = execFile(
      exe,
      [],
      { timeout: 40000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
      (error, out) => {
        if (error) return resolve(fallback);
        try {
          resolve(JSON.parse(out));
        } catch {
          resolve(fallback);
        }
      },
    );
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(request));
  });
}

function syncTotals(data, games, rows, account, running = []) {
  const times = new Map();
  for (const [artifact, seconds] of rows) {
    if (
      typeof artifact !== 'string' ||
      !Number.isSafeInteger(seconds) ||
      seconds <= 0 ||
      seconds > 3600000000
    )
      continue;
    const id = 'epic:' + artifact.toLowerCase();
    times.set(id, Math.max(times.get(id) || 0, seconds * 1000));
  }
  let count = 0;
  for (const g of games) {
    if (g.platform !== 'epic' || running.includes(g.id)) continue;
    const total = times.get(g.id.toLowerCase());
    if (!total) continue;
    count++;
    const old = data.clocks?.[g.id];
    if (old?.account === account && old.total >= total) continue;
    data.clocks ??= {};
    data.clocks[g.id] = { account, total, local: clock.localTime(data, g.id), source: 'Epic Games' };
  }
  return count;
}

function create({
  file,
  exe,
  safeStorage,
  shell,
  data,
  games,
  running,
  save,
  changed,
  run = (request) => invoke(exe, request),
}) {
  let busy = false;
  let session;
  let error = '';
  if (fs.existsSync(file)) {
    try {
      session = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
    } catch {
      error = 'auth';
    }
  }
  const status = () => ({
    connected: !!session,
    busy,
    error,
    last: session?.last || 0,
    count: session?.count || 0,
  });
  function persist(next) {
    const buffer = safeStorage.encryptString(JSON.stringify(next));
    fs.writeFileSync(file + '.tmp', buffer, { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
    session = next;
  }
  return async function call(action, value) {
    if (action === 'info') return status();
    if (busy) return { ...status(), error: 'busy' };
    if (action === 'unlink') {
      fs.rmSync(file, { force: true });
      fs.rmSync(file + '.tmp', { force: true });
      session = null;
      error = '';
      return status();
    }
    if (action === 'auto' && (!session || error === 'auth' || running().length)) return status();
    busy = true;
    try {
      if (!safeStorage.isEncryptionAvailable()) throw Error('storage');
      if (action === 'login') {
        const { url } = await run({ action: 'login' });
        const u = new URL(url);
        if (u.origin !== 'https://www.epicgames.com' || u.pathname !== '/id/login') throw Error('login');
        await shell.openExternal(u.href);
        error = '';
      } else {
        let req;
        if (action === 'code') {
          let code = String(value || '').trim();
          if (code.startsWith('{')) {
            try {
              code = JSON.parse(code).authorizationCode;
            } catch {
              code = '';
            }
          }
          if (typeof code !== 'string' || !/^[a-zA-Z0-9._-]{16,512}$/.test(code)) throw Error('auth');
          req = { action: 'code', value: code };
        } else if ((action === 'sync' || action === 'auto') && session)
          req = { action: 'refresh', value: session.refresh };
        else throw Error('auth');
        const result = await run(req);
        if (result.account && result.refresh) {
          const next = { account: result.account, refresh: result.refresh };
          if (session?.account === result.account)
            Object.assign(next, { count: session.count, last: session.last });
          if (Array.isArray(result.rows)) {
            next.count = syncTotals(data, games(), result.rows, result.account, running());
            next.last = Date.now();
          }
          persist(next);
          if (Array.isArray(result.rows)) {
            save();
            changed();
          }
        }
        error = result.error || '';
      }
    } catch (e) {
      error = ['auth', 'storage'].includes(e.message) ? e.message : 'offline';
    } finally {
      busy = false;
    }
    return status();
  };
}
module.exports = { create, syncTotals, invoke };
