let scopePad = 'global',
  selectedPad = -1,
  padStatus = {},
  testSticks = null,
  signature = '';
function newTest() {
  testSticks = [0, 1].map(() => ({
    bins: Array(36).fill(0),
    x: new Set(),
    y: new Set(),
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
  const choices = [0, 8, 9, 10, 11, 12].map((n) => [n, n ? n + ' bits' : 'Native']);
  return (
    '<div class="wide padHead">' +
    flex(
      '<div id="pad-choice"></div>',
      select('padScope', profiles, scopePad),
      btn('rumble', 'Vibrer', 'gamepad'),
      btn('testReset', 'Effacer', 'refresh'),
    ) +
    '<div class="keydots"><i></i> Position brute <i></i> Sortie calculée<span id="pressed"></span></div></div>' +
    padValues()
      .map((p, i) =>
        card(
          i ? 'Stick droit' : 'Stick gauche',
          `<canvas id="stick${i}" class="stickplot" width="460" height="460"></canvas>
 <div id="coords${i}" class="coords"></div>` +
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
      '<div id="pad-state"></div><div id="batteries"></div>' +
        row('Navigation dans Myrix', check('gamepad')) +
        flex(
          btn('padReset', 'Réinitialiser le profil', 'refresh'),
          sysButtons({ bluetooth: 'Bluetooth', mouse: 'Souris', keyboard: 'Clavier' }),
        ) +
        note(
          'Laisse les sticks au repos une seconde pour mesurer la dérive. Fais un tour complet du bord pour la circularité.',
        ),
      true,
    )
  );
}
function padInfo(st) {
  padStatus = st;
  const el = $('#pad-state');
  if (!el) return;
  const active = st.active;
  const a = active
    ? 'Sortie Xbox ' + (st.slot + 1) + ' · ' + (gameById(st.game)?.name || 'Profil global')
    : st.pending
      ? 'Connexion…'
      : st.error || 'Aperçu local · XInput et ViGEmBus requis pour le jeu';
  const html =
    row(a, btn('padToggle', active || st.pending ? 'Déconnecter' : 'Activer la sortie', 'gamepad', !active)) +
    (active
      ? note('Sélectionne la sortie virtuelle en jeu. Les deux manettes peuvent être visibles.') +
        '<small id="readback"></small>'
      : '');
  if (el.dataset.state !== a) {
    el.dataset.state = a;
    el.innerHTML = html;
  }
  if (active && $('#readback'))
    $('#readback').textContent = 'Valeurs relues sur Xbox ' + (st.slot + 1) + ' · ' + st.axes.join('  /  ');
}
async function padUpdate(action) {
  const serial = ui.serial;
  const st = await callPC('pad', { action });
  if (ui.serial === serial) padInfo(st);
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
    test.x.add(Math.round(out[0] * 32767));
    test.y.add(Math.round(out[1] * 32767));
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
      xy(raw) +
      '\n' +
      xy(out) +
      '\nNiveaux vus X/Y ' +
      test.x.size +
      ' / ' +
      test.y.size +
      '\n' +
      metric +
      '　·　Repos ' +
      (test.last == null ? '…' : test.last + ' %');
  }
}
function watchSticks(serial) {
  newTest();
  let prev = 0;
  function frame(now) {
    if (ui.serial !== serial || !hub.open) return;
    if (now - prev > 15 && navigator.getGamepads && !document.hidden) {
      drawSticks([...navigator.getGamepads()].filter(Boolean));
      prev = now;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  safe(padUpdate)();
  ui.timer = setInterval(() => safe(padUpdate)(), 600);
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
  if (k === 'padReset') {
    if (scopePad === 'global') all.global = [0, 1].map(() => ({ zone: 0, bits: 0, curve: 1 }));
    else delete all[scopePad];
  } else {
    const values = padValues();
    values[i][{ padBits: 'bits', padZone: 'zone', padCurve: 'curve' }[k]] = +v;
    all[scopePad] = values;
  }
  await setSetting({ stickProfiles: all });
  newTest();
  if (k === 'padReset') openHub('pad');
}
