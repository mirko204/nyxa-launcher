const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

function transport(native) {
  let worker;
  function request(command) {
    if (!worker) {
      const child = spawn(path.join(native, 'display.exe'), [], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      worker = child;
      const fail = () => {
        if (worker === child) worker = null;
        child.pending?.reject(Error('Module écran indisponible'));
        child.pending = null;
      };
      child.once('error', fail);
      child.stdin.on('error', fail);
      child.once('close', fail);
      readline.createInterface({ input: child.stdout }).on('line', (line) => {
        const pending = child.pending;
        child.pending = null;
        try {
          pending?.resolve(JSON.parse(line));
        } catch {
          pending?.reject(Error('Réponse écran illisible'));
        }
      });
    }
    return new Promise((resolve, reject) => {
      worker.pending = { resolve, reject };
      worker.stdin.write(command + '\n');
    });
  }
  request.end = () => worker?.stdin.end();
  return request;
}
const errors = {
  custom: 'Mode absent. Création refusée ou indisponible sur ce pilote AMD.',
  mode: 'Windows a refusé la résolution ou la fréquence.',
  scale: 'Mise à l’échelle refusée par AMD.',
  color: 'Ce réglage couleur est refusé par le pilote.',
  gamma: 'Gamma ou RVB non pris en charge dans ce mode.',
  restore: 'Restauration incomplète. Vérifie les paramètres d’affichage Windows.',
  expired: 'Essai terminé. Relance le test.',
  gone: 'Écran déconnecté. Actualise la liste.',
  busy: 'Un profil est déjà actif.',
};
function encode(p) {
  if (
    !p ||
    ![p.mode, p.colors, p.rgb].every(Array.isArray) ||
    p.mode.length !== 3 ||
    p.colors.length !== 5 ||
    p.rgb.length !== 4
  )
    throw Error('Réglages incomplets');
  const values = [p.id, ...p.mode, p.scale, ...p.colors, ...p.rgb];
  if (
    !values.every((x) => Number.isSafeInteger(x) && Math.abs(x) <= 4294967295) ||
    p.mode.some((x, i) => x < [320, 200, 1][i] || x > [16384, 16384, 1000][i])
  )
    throw Error('Résolution ou fréquence invalide');
  return values.join(' ');
}
module.exports = function ({ native, data, store, getGames, notify, request = transport(native) }) {
  const profiles = (data.screenProfiles ??= {});
  let active,
    chain = Promise.resolve(),
    timer;
  const enqueue = (fn) => {
    const result = chain.then(fn);
    chain = result.catch(() => {});
    return result;
  };
  async function send(command) {
    const result = await request(command);
    if (result.error) throw Error(errors[result.error] || 'Réglage refusé');
    return result;
  }
  function clear() {
    clearTimeout(timer);
    active = null;
  }
  async function undo() {
    if (!active) return;
    clear();
    await send('undo');
  }
  async function call({ op, game = '', p, id }) {
    if (op === 'list')
      return {
        ...(await send('list')),
        profiles,
        playing: active?.playing || '',
      };
    if (active?.playing) {
      if (op === 'undo') return;
      throw Error('Profil en jeu actif');
    }
    if (op === 'undo') return undo();
    if (game && (!getGames().some((g) => g.id === game) || Object.hasOwn(Object.prototype, game)))
      throw Error('Jeu inconnu');
    if (op === 'remove' && game) {
      await undo();
      delete profiles[game];
      store.save();
      return;
    }
    if (op === 'keep') {
      if (!active || active.game !== game) throw Error('Essai terminé');
      const tested = active.p;
      clear();
      await send(game ? 'save' : 'keep');
      if (game) {
        profiles[game] = tested;
        store.save();
      }
      return;
    }
    if (op !== 'test' && op !== 'reset') throw Error('Commande inconnue');
    if (op === 'reset' && (game || !Number.isSafeInteger(id))) throw Error('Écran invalide');
    const command = op === 'test' ? 'test ' + encode(p) : 'reset ' + id;
    if (active && (op === 'reset' || active.game !== game || active.p?.id !== p.id)) await undo();
    clear();
    await send(command);
    const trial = (active = { game, p });
    timer = setTimeout(
      () =>
        enqueue(async () => {
          if (active === trial) await undo();
        }),
      15000,
    );
    timer.unref();
    return { until: Date.now() + 15000 };
  }
  const warn = (e) => notify('Écran', e.message);
  return {
    call: (a) => enqueue(() => call(a)),
    start: (id) =>
      enqueue(async () => {
        if (!Object.hasOwn(profiles, id) || active?.playing) return;
        await undo();
        await send('game ' + encode(profiles[id]));
        active = { playing: id };
      }).catch(warn),
    stop: (id) =>
      enqueue(async () => {
        if (active?.playing === id) await undo();
      }).catch(warn),
    shutdown: () =>
      enqueue(async () => {
        try {
          await undo();
        } finally {
          request.end?.();
        }
      }).catch(warn),
  };
};
