const { spawn } = require('node:child_process');
const { profile } = require('../renderer/controls');
const { meter } = require('./pad-readback');
module.exports = ({ data, native, game, notify }) => {
  let child = null,
    status = { active: false },
    revision = 0,
    readings = null,
    currentGame,
    requestedAt,
    last = null;
  function sync() {
    if (!child) return;
    const id = game();
    const settings = profile(data.settings, id);
    const cfg = settings.map(({ bits, zone, curve }) => [bits, zone, curve].join(' ')).join(' ');
    if ((last !== cfg || currentGame !== id) && !child.stdin.destroyed) {
      last = cfg;
      currentGame = id;
      readings = meter(
        settings.map((s) => s.bits),
        ++revision,
      );
      requestedAt = performance.now();
      status = { pending: true };
      child.stdin.write(cfg + ' ' + revision + '\n');
    }
  }
  function stop() {
    const p = child;
    child = null;
    readings = null;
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
        readings.read(line);
      });
    return status;
  }
  return {
    stop,
    sync,
    run({ action } = {}) {
      if (action === 'start' && !child) return start();
      if (action === 'clear') {
        last = null;
        sync();
      }
      if (action === 'stop') stop();
      if (child) {
        const measured = readings.snapshot();
        if (measured) {
          status = { active: true, slot: measured.slot, game: currentGame };
          return { ...status, ...measured };
        }
        if (status.active || performance.now() - requestedAt > 4000) return { ...status, unavailable: true };
      }
      return status;
    },
  };
};
