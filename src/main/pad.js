const { spawn } = require('node:child_process');
const { profile } = require('../renderer/controls');
const { meter } = require('./pad-readback');
const path = require('node:path');
const fs = require('node:fs');
function launchWindows(native, exclusive, journal, recover = false) {
  if (process.platform !== 'win32') throw Error('Sortie virtuelle disponible sous Windows.');
  if (exclusive)
    return spawn(
      process.execPath,
      [path.join(native, 'pad-exclusive.cjs'), journal, recover ? 'recover' : 'start'],
      {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore'],
      },
    );
  return spawn(path.join(native, 'sticks.exe'), [], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}
const phases = {
  hide: 'Vérification de HidHide…',
  reconnect: 'Débranche puis rebranche le récepteur sous 20 s. Rallume la manette.',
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
    10: [
      'hideDriver',
      'HidHide requis pour une seule manette',
      'Installe HidHide avec son outil en ligne de commande, redémarre Windows puis réessaie.',
    ],
    11: [
      'hideDriver',
      'HidHide inaccessible',
      'Ferme le client de configuration HidHide et vérifie que le pilote et son outil CLI sont à jour.',
    ],
    12: [
      'ambiguous',
      'Récepteur XInput non identifié',
      'Garde une seule manette XInput. Essaie un câble USB si le récepteur est partagé.',
    ],
    13: [
      'conflict',
      'Configuration HidHide incompatible',
      'Vérifie le mode inversé ou une liste de périphériques masqués en attente dans HidHide.',
    ],
    14: [
      'visibility',
      'Impossible de vérifier une manette unique',
      'Ferme ton jeu et les autres logiciels de manette. Rebranche le récepteur puis réessaie.',
    ],
    15: [
      'restore',
      'Vérifie la restauration dans HidHide',
      'Dans Devices, décoche ta manette si elle reste masquée. Ferme le client HidHide et relance Myrix.',
    ],
    9: ['timeout', 'Le module manette ne répond pas', 'Reconnecte la manette puis relance Myrix.'],
  }[code] || ['module', 'Module manette indisponible (' + code + ')', 'Vérifie ton installation de Myrix.'];
  return { active: false, reason, error, hint };
}
module.exports = ({ data, native, game, notify, journal, launch = launchWindows }) => {
  let child = null,
    status = { active: false },
    closing = null,
    exclusive = false,
    verified = false,
    revision = 0,
    readings = null,
    currentGame,
    requestedAt,
    deadline,
    last = null;
  function settle(p) {
    status = { closing: true, phase: 'Restauration de la manette…' };
    closing = new Promise((resolve) => {
      const finish = (code) => {
        if (!closing) return;
        closing = null;
        status = code === 15 || (journal && fs.existsSync(journal)) ? failure(15) : { active: false };
        if (status.error) notify('Manette', status.error);
        resolve();
      };
      p.once('close', finish);
    });
    return closing;
  }
  if (journal && fs.existsSync(journal)) {
    try {
      const recovery = launch(native, true, journal, true);
      recovery.on('error', () => {});
      recovery.stdout.resume();
      settle(recovery);
    } catch {
      status = failure(15);
    }
  }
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
    if (closing) return closing;
    clearTimeout(deadline);
    const p = child;
    child = null;
    readings = null;
    last = null;
    status = { active: false };
    if (!p || p.exitCode != null || p.signalCode != null) return;
    p.stdin.end('stop\n');
    if (exclusive) return settle(p);
    const timeout = setTimeout(() => p.kill(), 900);
    p.once('close', () => clearTimeout(timeout));
  }
  function start() {
    if (child) return status;
    if (journal && fs.existsSync(journal)) return (status = failure(15));
    exclusive = data.settings.stickExclusive === true;
    verified = false;
    const p = (child = launch(native, exclusive, journal));
    p.stdin.on('error', () => {});
    status = { pending: true };
    const fail = (code) => {
      if (child !== p) return;
      if (p.exitCode != null || p.signalCode != null) child = null;
      stop();
      status = failure(code);
      notify('Manette', status.error);
    };
    deadline = setTimeout(() => fail(9), exclusive ? 60000 : 20000);
    p.once('error', (err) => fail(err.code || -1));
    p.once('close', (code) => fail(code ?? -1));
    require('node:readline')
      .createInterface({ input: p.stdout })
      .on('line', (line) => {
        if (child !== p) return;
        if (line === 'exclusive') {
          verified = true;
          return;
        }
        if (line.startsWith('phase ') && Object.hasOwn(phases, line.slice(6))) {
          status = { pending: true, phase: phases[line.slice(6)] };
          requestedAt = performance.now();
          return;
        }
        if (exclusive && !verified) return;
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
      if (closing) return status;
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
          status = { active: true, slot: measured.slot, game: currentGame, exclusive: exclusive && verified };
          return { ...status, ...measured };
        }
        if (
          status.active ||
          (status.phase !== phases.choose &&
            status.phase !== phases.reconnect &&
            performance.now() - requestedAt > 5000)
        )
          return { ...status, unavailable: true };
      }
      return status;
    },
  };
};
