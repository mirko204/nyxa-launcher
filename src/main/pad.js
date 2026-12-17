const { spawn, execFile } = require('node:child_process');
const { profile } = require('../renderer/controls');
const { meter } = require('./pad-readback');
const path = require('node:path');
const fs = require('node:fs');
function launchWindows(native, exclusive, journal, recover = false, auto = false) {
  if (process.platform !== 'win32') throw Error('Sortie virtuelle disponible sous Windows.');
  if (exclusive)
    return spawn(
      process.execPath,
      [path.join(native, 'pad-exclusive.cjs'), journal, recover ? 'recover' : auto ? 'auto' : 'start'],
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
  waiting: 'En attente de la manette…',
  hide: 'Vérification de HidHide…',
  reconnect: 'Débranche puis rebranche le récepteur sous 20 s. Rallume la manette.',
  wake: 'Allume la manette et appuie sur un bouton.',
  choose: 'Plusieurs manettes détectées. Appuie sur A sur celle à utiliser.',
  driver: 'Vérification de ViGEmBus…',
  verify: 'Vérification de la Xbox virtuelle…',
  compat: 'Nouvel essai avec XInput 9.1.0…',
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
    5: ['verify', 'Connexion Xbox virtuelle perdue', 'Ferme le jeu puis clique sur Réessayer.'],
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
    16: ['missingOutput', 'Aucune nouvelle Xbox détectée (16)', 'Ferme le jeu puis clique sur Réessayer.'],
    17: [
      'extraOutput',
      'Plusieurs nouvelles manettes détectées',
      'Ferme les autres logiciels de manette puis réessaie.',
    ],
    18: ['echo', 'Les axes virtuels ne répondent plus', 'Reconnecte le récepteur puis clique sur Réessayer.'],
    19: ['noEcho', 'Xbox détectée, aucun retour des sticks (19)', 'Ferme le jeu puis clique sur Réessayer.'],
    9: ['timeout', 'Le module manette ne répond pas', 'Reconnecte la manette puis relance Myrix.'],
  }[code] || ['module', 'Module manette indisponible (' + code + ')', 'Vérifie ton installation de Myrix.'];
  return { active: false, reason, error, hint };
}
module.exports = ({ data, native, game, notify, journal, launch = launchWindows }) => {
  let child = null,
    status = { active: false },
    closing = null,
    automatic = false,
    retry = null,
    losses = 0,
    launching,
    launchTimer,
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
        if (code === 15 || (journal && fs.existsSync(journal))) {
          status = failure(15);
          notify('Manette', status.error);
        } else if (!status.error) status = { active: false };
        resolve();
        if (automatic && !status.error) connect();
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
  // The process tracker can take several seconds to see a newly launched title.
  function visiblePads() {
    return new Promise((resolve, reject) => {
      execFile(
        path.join(native, 'pad-check.exe'),
        ['--visible'],
        { windowsHide: true, timeout: 4000 },
        (error, out) => (error ? reject(error) : resolve(out.trim())),
      );
    });
  }
  async function prepare(id, rocket = false, probe = visiblePads) {
    if (!rocket && (!automatic || !child || game())) return;
    if (rocket && !child && !automatic) return true;
    const block = (message) => {
      notify('Rocket League · Manette', message);
      return false;
    };
    if (rocket && !child) return block(status.error || 'Attends la connexion de la manette dans Myrix.');
    if (rocket && !exclusive) return block('Active « Manette virtuelle seule » dans Périphériques.');
    const processAtStart = child;
    if (data.settings.stickProfiles?.[id]) {
      clearTimeout(launchTimer);
      launching = id;
      launchTimer = setTimeout(() => {
        launching = undefined;
        sync();
      }, 60000);
      launchTimer.unref?.();
      sync();
    }
    // Only wait for a handshake in progress, never for a sleeping pad.
    for (
      let i = 0;
      i < (rocket ? 400 : 60) &&
      child &&
      status.pending &&
      !status.waiting &&
      status.phase !== phases.reconnect &&
      !readings?.snapshot();
      i++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!rocket) return;
    if (status.waiting) {
      try {
        if ((await probe()) === '0 0' && status.waiting && child === processAtStart) return true;
      } catch {
        return block('Contrôle Windows indisponible. Réessaie.');
      }
      return block('Attends la connexion de la manette dans Myrix puis réessaie.');
    }
    const sample = readings?.snapshot();
    if (child !== processAtStart || !verified || !sample)
      return block(status.error || status.phase || 'Vérifie la sortie dans Périphériques.');
    let result;
    try {
      result = await probe();
    } catch {
      return block('Contrôle Windows indisponible. Réessaie.');
    }
    if (child !== processAtStart || !verified || readings?.snapshot()?.slot !== sample.slot)
      return block('La manette a changé. Réessaie.');
    if (!/^\d+ \d+$/.test(result)) return block('Contrôle Windows incomplet.');
    const [mask, count] = result.split(' ').map(Number);
    if (mask !== 1 << sample.slot || count > 1)
      return block(
        'Manettes visibles · XInput ' +
          mask.toString(2).replace(/0/g, '').length +
          ' · DirectInput ' +
          count +
          '. Ferme Steam et les autres logiciels de manette puis réessaie.',
      );
    return true;
  }
  function sync() {
    const running = game();
    if (running) {
      launching = undefined;
      clearTimeout(launchTimer);
    }
    if (!child) return;
    const id = running || launching;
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
      status = { pending: true, phase: status.phase, waiting: status.waiting };
      child.stdin.write(cfg + ' ' + revision + '\n');
    }
  }
  // The setting survives restart. A manual stop or shutdown cancels every
  // reconnect, including one queued during a previous HidHide cleanup.
  function stop() {
    automatic = false;
    clearTimeout(launchTimer);
    launching = undefined;
    return disconnect();
  }
  function configure() {
    const s = data.settings;
    const enabled = s.stickAuto === true && (Object.keys(s.stickProfiles || {}).length > 0 || !!s.stickBits);
    if (enabled !== automatic) {
      automatic = enabled;
      losses = 0;
      if (!enabled) {
        clearTimeout(launchTimer);
        launching = undefined;
      }
      if (child || !enabled) disconnect(true);
    }
    if (!automatic || child) return sync();
    if (!closing && !retry && !status.error) connect();
  }
  function connect() {
    try {
      return start();
    } catch (e) {
      disconnect();
      return (status = failure(e.code || -1));
    }
  }
  function disconnect(waitForExit = false) {
    clearTimeout(retry);
    retry = null;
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
    if (waitForExit) return settle(p);
  }
  function start() {
    if (child) return status;
    if (journal && fs.existsSync(journal)) return (status = failure(15));
    clearTimeout(retry);
    retry = null;
    exclusive = automatic || data.settings.stickExclusive === true;
    verified = false;
    const p = (child = launch(native, exclusive, journal, false, automatic));
    p.stdin.on('error', () => {});
    status = { pending: true };
    let stableSince;
    const fail = (code) => {
      if (child !== p) return;
      if (p.exitCode != null || p.signalCode != null) child = null;
      disconnect();
      if (stableSince != null && performance.now() - stableSince > 15000) losses = 0;
      if (automatic && (code === 7 || code === 2) && !closing && ++losses <= 3) {
        status = { pending: true, waiting: true, phase: phases.waiting };
        retry = setTimeout(() => {
          retry = null;
          if (automatic && !child && !closing) connect();
        }, 1000 * losses);
        return;
      }
      status = failure(code);
      notify('Manette', status.error);
    };
    const armDeadline = () => {
      clearTimeout(deadline);
      deadline = setTimeout(() => fail(9), exclusive ? 60000 : 20000);
    };
    armDeadline();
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
          if (automatic && line === 'phase reconnect') notify('Manette', phases.reconnect);
          const waiting = line === 'phase waiting';
          if (waiting) {
            clearTimeout(deadline);
            deadline = null;
          } else if (!deadline) armDeadline();
          status = { pending: true, phase: phases[line.slice(6)], waiting };
          requestedAt = performance.now();
          return;
        }
        if (exclusive && !verified) return;
        if (readings.read(line) && deadline) {
          stableSince = performance.now();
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
    configure,
    prepare,
    run({ action } = {}) {
      if (closing) return status;
      if (action === 'start' && !child) {
        losses = 0;
        return connect();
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
          (!status.waiting &&
            status.phase !== phases.choose &&
            status.phase !== phases.reconnect &&
            performance.now() - requestedAt > 5000)
        )
          return { ...status, unavailable: true };
      }
      return status;
    },
  };
};
