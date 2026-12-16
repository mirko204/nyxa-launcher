const { spawn } = require('node:child_process');
const { profile } = require('../renderer/controls');
module.exports = ({ data, native, game, notify }) => {
  let child = null,
    status = { active: false },
    last = null;
  function sync() {
    if (!child) return;
    const cfg = profile(data.settings, game())
      .map(({ bits, zone, curve }) => [bits, zone, curve].join(' '))
      .join(' ');
    if (last !== cfg && !child.stdin.destroyed) {
      last = cfg;
      child.stdin.write(cfg + '\n');
    }
  }
  function stop() {
    const p = child;
    child = null;
    last = null;
    status = { active: false };
    if (!p) return;
    p.stdin.end('stop\n');
    const timeout = setTimeout(() => p.kill(), 900);
    p.once('close', () => clearTimeout(timeout));
  }
  function start() {
    if (child) return status;
    if (process.platform !== 'win32') throw Error('Sortie virtuelle disponible sous Windows.');
    const p = (child = spawn(require('node:path').join(native, 'sticks.exe'), [], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    }));
    p.stdin.on('error', () => {});
    status = { pending: true };
    sync();
    const fail = (code) => {
      if (child !== p) return;
      stop();
      status.error =
        {
          2: 'Connecte une seule manette en mode XInput.',
          3: 'Pilote ViGEmBus absent ou incompatible.',
          4: 'Connexion à la manette virtuelle impossible.',
          5: 'Sortie XInput non vérifiée.',
        }[code] || 'Module de manette indisponible.';
      notify('Manette', status.error);
    };
    p.once('error', () => fail(-1));
    p.once('close', fail);
    require('node:readline')
      .createInterface({ input: p.stdout })
      .on('line', (line) => {
        if (child !== p) return;
        const [source, slot, ...axes] = line.split(' ').map(Number);
        if (axes.length === 4) status = { active: true, source, slot, axes, game: game() };
      });
    return status;
  }
  return {
    stop,
    sync,
    run({ action } = {}) {
      if (action === 'start') return start();
      if (action === 'stop') stop();
      return status;
    },
  };
};
