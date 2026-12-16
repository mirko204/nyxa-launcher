let scopePad = 'global',
  selectedPad = -1,
  padStatus = {},
  testSticks = null,
  signature = '';
function newTest() {
  testSticks = [0, 1].map(() => ({
    bins: Array(36).fill(0),
    rest: [],
    last: null,
  }));
}
function padValues() {
  return controls.profile(S.settings, scopePad);
}
function padOptions() {
  if (scopePad !== 'global' && !S.games.some((g) => g.id === scopePad)) scopePad = 'global';
  const profiles = [['global', 'Tous les jeux'], ...S.games.map((g) => [g.id, g.name])];
  const values = padValues();
  const choices = [0, 8, 9, 10, 11, 12].map((n) => [n, n ? n + ' bits' : 'Native']);
  return (
    '<div class="wide padHead">' +
    flex(
      '<div id="pad-choice"></div>',
      select('padScope', profiles, scopePad),
      btn('rumble', 'Vibrer', 'gamepad'),
      btn('testReset', 'Effacer', 'refresh'),
    ) +
    '<div class="padQuick"><div class="padPresets" role="group" aria-label="Résolution des deux sticks">' +
    choices
      .map(([bits, label]) => {
        const active = values.every((v) => v.bits === bits);
        return `<button type="button" class="hb ${active ? 'white' : ''}" data-h="bothBits:${bits}" aria-pressed="${active}">${label}</button>`;
      })
      .join('') +
    '</div><label>Connexion automatique ' +
    check('stickAuto') +
    '</label></div>' +
    row('Manette virtuelle seule · HidHide', check('stickExclusive')) +
    '<div id="pad-state" role="status"></div><div class="keydots"><i></i> Position brute <i></i> Sortie calculée<span id="pressed"></span></div></div>' +
    values
      .map((p, i) =>
        card(
          i ? 'Stick droit' : 'Stick gauche',
          `<canvas id="stick${i}" class="stickplot" width="460" height="460"></canvas>
 <div id="coords${i}" class="coords"></div><div class="levels" id="levels${i}"></div>` +
            row('Résolution', select('padBits:' + i, choices, p.bits)) +
            row('Zone morte (%)', sliderH('padZone:' + i, p.zone, 0, 45)) +
            row(
              'Courbe',
              select(
                'padCurve:' + i,
                [
                  [1, 'Linéaire'],
                  [1.5, 'Progressive'],
                  [2, 'Précise'],
                  [0.5, 'Rapide'],
                ],
                p.curve,
              ),
            ),
        ),
      )
      .join('') +
    card(
      'Sortie en jeu',
      '<div id="batteries"></div>' +
        note(
          'Le choix en haut règle les deux sticks. En mode automatique, HidHide masque la manette physique aux autres applis. Coupe la connexion automatique pour la libérer.',
        ),
      row('Navigation dans Myrix', check('gamepad')) +
        flex(
          btn('padReset', 'Réinitialiser le profil', 'refresh'),
          sysButtons({ bluetooth: 'Bluetooth', mouse: 'Souris', keyboard: 'Clavier' }),
        ) +
        note(
          'En 8 bits, la case blanche indique le niveau actuel et les violettes les niveaux déjà lus. Parcours chaque axe lentement.',
        ),
      true,
    )
  );
}
function showLevels(st, i) {
  const box = $('#levels' + i);
  if (!box) return;
  const bits = st.bits?.[i];
  if (!st.levels) {
    const selected = padValues()[i].bits;
    const message =
      st.error ||
      (st.unavailable
        ? 'Lecture Windows indisponible'
        : st.pending || st.closing
          ? st.phase || 'Connexion…'
          : (selected ? 2 ** selected + ' niveaux possibles · ' : '') +
            (S.settings.stickAuto ? 'Choisis une résolution' : 'Clique sur « Activer la sortie »'));
    box.classList.toggle('padError', Boolean(st.error || st.unavailable));
    if (box.dataset.key !== message) {
      box.dataset.key = message;
      box.textContent = message;
    }
    return;
  }
  box.classList.remove('padError');
  const total = 2 ** bits;
  const label = bits ? bits + ' bits · ' + total + ' niveaux' : 'XInput natif';
  const grid = label + '/' + st.revision;
  if (box.dataset.key !== grid) {
    box.dataset.key = grid;
    box.innerHTML =
      `<div class="levelTitle"><b>Sortie Windows</b><span>${label}</span></div>` +
      ['X', 'Y']
        .map(
          (
            axis,
          ) => `<div class="levelAxis"><div><b>${axis}</b> <strong></strong><span>${bits ? ' / ' + (total - 1) : ''}</span><small></small></div>
        ${bits === 8 ? '<canvas width="640" height="40" title="De 0 à 255, ligne par ligne · Blanc = actuel · Violet = déjà lu"></canvas>' : ''}</div>`,
        )
        .join('');
  }
  box.querySelectorAll('.levelAxis').forEach((el, j) => {
    const idx = 2 * i + j,
      n = st.levels[idx],
      count = st.counts[idx];
    const key = n + '/' + count;
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    el.querySelector('strong').textContent = n;
    el.querySelector('small').textContent = bits ? count + ' / ' + total + ' vus' : 'Valeur signée';
    el.title = 'XInput brut ' + st.axes[idx];
    if (bits !== 8) return;
    const c = el.querySelector('canvas').getContext('2d');
    c.clearRect(0, 0, 640, 40);
    st.marks[idx].forEach((seen, k) => {
      c.fillStyle = k === n ? '#fff' : seen ? '#bc7aff' : '#ffffff21';
      c.fillRect((k % 64) * 10, Math.floor(k / 64) * 10, 8, 8);
    });
  });
}
function padInfo(st) {
  padStatus = st;
  const el = $('#pad-state');
  if (!el) return;
  const auto = $('#hub [data-hset="stickAuto"]').checked;
  const single = $('#hub [data-hset="stickExclusive"]');
  single.disabled = !!(st.active || st.pending || st.closing);
  single.closest('.hr').hidden = auto;
  const legend = $('#hub .keydots');
  if (legend.dataset.live !== String(!!st.exclusive)) {
    legend.dataset.live = String(!!st.exclusive);
    legend.innerHTML =
      (st.exclusive ? '<i></i> Sortie Windows relue' : '<i></i> Position brute <i></i> Sortie calculée') +
      '<span id="pressed"></span>';
  }
  const resolutions = st.bits
    ? [...new Set(st.bits)].map((b) => (b ? b + ' bits' : 'Natif')).join(' / ')
    : '';
  const name = gameById(st.game)?.name || 'Profil global';
  const message =
    st.error ||
    (st.unavailable
      ? 'Lecture Windows indisponible'
      : st.active
        ? [
            st.exclusive ? 'Une seule Xbox vérifiée' : 'Xbox virtuelle ' + (st.slot + 1),
            resolutions,
            name,
          ].join(' · ')
        : st.pending || st.closing
          ? st.phase || 'Connexion…'
          : auto
            ? 'Choisis une résolution pour connecter la manette.'
            : single.checked
              ? 'Manette virtuelle seule avec HidHide'
              : 'Les jeux peuvent détecter deux manettes.');
  const action = st.closing
    ? ''
    : st.error
      ? 'Réessayer'
      : auto
        ? ''
        : st.active
          ? 'Déconnecter'
          : st.pending
            ? 'Annuler'
            : 'Activer la sortie';
  const key = [message, action, st.hint].join('|');
  if (el.dataset.state !== key) {
    el.dataset.state = key;
    el.classList.toggle('padError', Boolean(st.error || st.unavailable));
    el.classList.toggle('padVerified', !!st.exclusive && !st.unavailable);
    const help =
      st.reason === 'hideDriver'
        ? btn('padHideDriver', 'Obtenir HidHide', 'external')
        : st.reason === 'driver'
          ? btn('padDriver', 'Obtenir ViGEmBus', 'external')
          : '';
    el.innerHTML =
      row(message, action ? flex(help, btn('padToggle', action, 'gamepad', !st.active && !st.pending)) : '') +
      (st.hint ? note(st.hint) : '');
  }
  for (let i = 0; i < 2; i++) showLevels(st, i);
}
let padRequest = 0;
async function padUpdate(action) {
  const serial = ui.serial,
    request = ++padRequest;
  try {
    const st = await callPC('pad', { action });
    if (ui.serial === serial && request === padRequest) padInfo(st);
  } catch (error) {
    if (ui.serial === serial && request === padRequest) padInfo({ unavailable: true, error: errMsg(error) });
    if (action) throw error;
  }
}
function drawSticks(pads) {
  const target = $('#pad-choice');
  if (!target) return;
  const list = pads.map((d) => [d.index, d.id]);
  const key = JSON.stringify(list);
  if (!target.children.length || signature !== key) {
    selectedPad = pads.find((d) => d.index === selectedPad)?.index ?? pads[0]?.index ?? -1;
    target.innerHTML = list.length
      ? select('padDevice', list, selectedPad)
      : '<small>Appuie sur un bouton pour connecter ta manette</small>';
    signature = key;
    newTest();
  }
  const pad = pads.find((d) => d.index === selectedPad);
  $('#pressed').textContent =
    pad?.buttons
      .map((b, i) => (b.pressed ? i : null))
      .filter((n) => n !== null)
      .join('  ·  ') || '';
  const settings = padValues();
  for (let i = 0; i < 2; i++) {
    const canvas = $('#stick' + i),
      c = canvas.getContext('2d'),
      test = testSticks[i],
      p = settings[i];
    if (canvas.dataset.zone != null) p.zone = +canvas.dataset.zone;
    const raw = [pad?.axes[2 * i] ?? 0, pad?.axes[2 * i + 1] ?? 0],
      out = controls.pair(...raw, p);
    c.setTransform(2, 0, 0, 2, 230, 230);
    c.clearRect(-115, -115, 230, 230);
    const circle = (r, color, fill = false, a = 0, b = 0) => {
      c.beginPath();
      c.arc(a, b, r, 0, 2 * Math.PI);
      if (fill) {
        c.fillStyle = color;
        c.fill();
      } else {
        c.strokeStyle = color;
        c.stroke();
      }
    };
    circle(104, '#0d0a1c99', true);
    circle(104, '#ffffff50');
    c.beginPath();
    c.moveTo(-104, 0);
    c.lineTo(104, 0);
    c.moveTo(0, -104);
    c.lineTo(0, 104);
    c.strokeStyle = '#ffffff25';
    c.stroke();
    circle(p.zone * 1.04, '#c98fff38', true);
    circle(p.zone * 1.04, '#cd94ffbb');
    const info = $('#coords' + i);
    if (padStatus.exclusive) {
      if (!padStatus.axes) {
        info.textContent = 'Lecture Windows indisponible';
        continue;
      }
      const [x, y] = padStatus.axes.slice(i * 2, i * 2 + 2).map((v) => v / (v < 0 ? 32768 : 32767));
      circle(5, '#bc7aff', true, x * 104, -y * 104);
      info.textContent = 'Windows   X ' + x.toFixed(4) + '　Y ' + (-y).toFixed(4);
      continue;
    }
    if (!pad || pad.axes.length < 2 * i + 2) {
      info.textContent = 'En attente des axes…';
      continue;
    }
    const r = Math.hypot(...raw);
    const bin = (Math.round((Math.atan2(raw[1], raw[0]) * 18) / Math.PI) + 36) % 36;
    if (r > 0.55) test.bins[bin] = Math.max(r, test.bins[bin]);
    test.bins.forEach((v, n) => {
      if (!v) return;
      c.beginPath();
      c.arc(0, 0, 101, (n * Math.PI) / 18 - 0.08, (n * Math.PI) / 18 + 0.08);
      c.lineWidth = 3;
      c.strokeStyle = '#8de4c8';
      c.stroke();
      c.lineWidth = 1;
    });
    if (r < 0.25) {
      test.rest.push(r);
      if (test.rest.length > 60) test.rest.shift();
      if (test.rest.length === 60)
        test.last = Math.round((1000 * test.rest.reduce((a, b) => a + b)) / 60) / 10;
    } else test.rest = [];
    circle(6, 'white', true, ...raw.map((n) => n * 104));
    circle(4, '#bc7aff', true, ...out.map((n) => n * 104));
    const xy = (v) => 'X ' + v[0].toFixed(4) + '　Y ' + v[1].toFixed(4);
    const covered = test.bins.filter(Boolean).length;
    const metric =
      covered === 36
        ? 'Écart au cercle ' +
          ((100 * test.bins.reduce((a, b) => a + Math.abs(1 - b), 0)) / 36).toFixed(1) +
          ' %'
        : 'Tour ' + Math.round((covered / 36) * 100) + ' %';
    info.textContent =
      'Brut  ' +
      xy(raw) +
      '\nCalculé  ' +
      xy(out) +
      '\n' +
      metric +
      '　·　Repos ' +
      (test.last == null ? '…' : test.last + ' %');
  }
}
function watchSticks(serial) {
  newTest();
  let prev = 0,
    lastRead = -Infinity,
    busy = false;
  function poll() {
    const now = performance.now();
    if (busy || document.hidden || !hub.open || ui.serial !== serial) return;
    if (
      (padStatus.waiting || (!padStatus.active && !padStatus.pending && !padStatus.closing)) &&
      now - lastRead < 500
    )
      return;
    busy = true;
    lastRead = now;
    safe(padUpdate)().finally(() => {
      busy = false;
    });
  }
  poll();
  ui.timer = setInterval(poll, 40);
  function frame(now) {
    if (ui.serial !== serial || !hub.open) return;
    if (now - prev > 15 && navigator.getGamepads && !document.hidden) {
      drawSticks([...navigator.getGamepads()].filter(Boolean));
      prev = now;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
async function editPad(k, i, v) {
  if (k === 'padScope') {
    scopePad = v;
    return openHub('pad');
  }
  if (k === 'padDevice') {
    selectedPad = +v;
    newTest();
    return;
  }
  const all = { ...S.settings.stickProfiles };
  const scope = scopePad;
  if (k === 'padReset') {
    if (scopePad === 'global') all.global = [0, 1].map(() => ({ zone: 0, bits: 0, curve: 1 }));
    else delete all[scopePad];
  } else if (k === 'bothBits') {
    all[scope] = controls.selectBits(S.settings, scope, +v);
  } else {
    const values = padValues();
    values[i][{ padBits: 'bits', padZone: 'zone', padCurve: 'curve' }[k]] = +v;
    all[scopePad] = values;
  }
  await setSetting({ stickProfiles: all });
  if (scope !== scopePad || !hub.open || ui.tab !== 'pad') return;
  const chosen = padValues();
  for (const button of $$('#hub .padPresets button')) {
    const active = chosen.every((stick) => stick.bits === Number(button.dataset.h.split(':')[1]));
    button.classList.toggle('white', active);
    button.setAttribute('aria-pressed', String(active));
  }
  if (k === 'bothBits')
    chosen.forEach((value, i) => {
      $(`#hub [data-hset="padBits:${i}"]`).value = String(value.bits);
    });
  newTest();
  if (k === 'padReset') openHub('pad');
  else await padUpdate();
}
