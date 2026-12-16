const { spawn } = require('node:child_process');
const { profile } = require('../renderer/controls');
const { meter } = require('./pad-readback');
function launchWindows(native) {
  if (process.platform !== 'win32') throw Error('Sortie virtuelle disponible sous Windows.');
  return spawn(require('node:path').join(native, 'sticks.exe'), [], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}
const phases = {
  wake: 'Allume la manette et appuie sur un bouton.',
  choose: 'Plusieurs manettes détectées. Appuie sur A sur celle à utiliser.',
  driver: 'Vérification de ViGEmBus…',
  verify: 'Vérification de la Xbox virtuelle…',
};
function failure(code) {
  const [reason, error, hint] = {
    2: [
      'input',
      'Aucune manette XInput détectée',
      'Vérifie le mode PC / XInput de la manette et du récepteur. Essaie aussi en USB si possible.',
    ],
    3: [
      'driver',
      'ViGEmBus absent ou incompatible',
      'Vérifie le pilote ViGEmBus, puis réessaie. Le projet est archivé.',
    ],
    4: [
      'target',
      'Création de la Xbox virtuelle impossible',
      'Ferme les autres logiciels de manette virtuelle, puis réessaie.',
    ],
    5: [
      'verify',
      'Sortie Xbox non vérifiée',
      'Débranche les autres manettes et réessaie avant de lancer ton jeu.',
    ],
    6: [
      'multiple',
      'Plusieurs manettes XInput détectées',
      'Clique sur Réessayer puis appuie sur A sur une seule manette.',
    ],
    7: ['disconnect', 'Manette déconnectée', 'Reconnecte la manette ou son récepteur, puis réessaie.'],
    8: [
      'full',
      'Les quatre places XInput sont occupées',
      'Déconnecte une manette pour libérer une place pour la Xbox virtuelle.',
    ],
    0: ['pipe', 'Communication avec le module interrompue', 'Ferme complètement Myrix et relance-le.'],
    9: ['timeout', 'Le module manette ne répond pas', 'Reconnecte la manette puis relance Myrix.'],
  }[code] || ['module', 'Module manette indisponible (' + code + ')', 'Vérifie ton installation de Myrix.'];
  return { active: false, reason, error, hint };
}
module.exports = ({ data, native, game, notify, launch = launchWindows }) => {
  let child = null,
    status = { active: false },
    revision = 0,
    readings = null,
    currentGame,
    requestedAt,
    deadline,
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
      status = { pending: true, phase: status.phase };
      child.stdin.write(cfg + ' ' + revision + '\n');
    }
  }
  function stop() {
    clearTimeout(deadline);
    const p = child;
    child = null;
    readings = null;
    last = null;
    status = { active: false };
    if (!p || p.exitCode != null || p.signalCode != null) return;
    p.stdin.end('stop\n');
    const timeout = setTimeout(() => p.kill(), 900);
    p.once('close', () => clearTimeout(timeout));
  }
  function start() {
    if (child) return status;
    const p = (child = launch(native));
    p.stdin.on('error', () => {});
    status = { pending: true };
    const fail = (code) => {
      if (child !== p) return;
      stop();
      status = failure(code);
      notify('Manette', status.error);
    };
    deadline = setTimeout(() => fail(9), 20000);
    p.once('error', (err) => fail(err.code || -1));
    p.once('close', (code) => fail(code ?? -1));
    require('node:readline')
      .createInterface({ input: p.stdout })
      .on('line', (line) => {
        if (child !== p) return;
        if (line.startsWith('phase ') && Object.hasOwn(phases, line.slice(6))) {
          status = { pending: true, phase: phases[line.slice(6)] };
          requestedAt = performance.now();
          return;
        }
        if (readings.read(line) && deadline) {
          clearTimeout(deadline);
          deadline = null;
        }
      });
    sync();
    return status;
  }
  return {
    stop,
    sync,
    run({ action } = {}) {
      if (action === 'start' && !child) {
        try {
          return start();
        } catch (e) {
          stop();
          status = failure(e.code || -1);
          return status;
        }
      }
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
        if (status.active || (status.phase !== phases.choose && performance.now() - requestedAt > 5000))
          return { ...status, unavailable: true };
      }
      return status;
    },
  };
};
