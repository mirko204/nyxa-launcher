/* global callPC, S, esc, card, row, note, errMsg */
function mountDisplay(root) {
  const skip = -99999;
  let id,
    game = '',
    screen,
    profiles,
    screens,
    draft,
    deadline,
    interval,
    debounce,
    revision = 0,
    disposed = false;
  const get = (key) => root.querySelector('#display-' + key);
  const api = (op, extra = {}) => callPC('display', { op, id, game, ...extra });
  const label = (mode) => mode[0] + ' × ' + mode[1] + ' · ' + mode[2] + ' Hz';
  const options = (key, items, value, title) =>
    '<select aria-label="' +
    title +
    '" id="display-' +
    key +
    '">' +
    items
      .map(
        ([v, t]) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (String(v) === String(value) ? 'selected' : '') +
          '>' +
          esc(t) +
          '</option>',
      )
      .join('') +
    '</select>';
  const button = (key, title, white = false) =>
    '<button class="hb ' + (white ? 'white' : '') + '" id="display-' + key + '">' + title + '</button>';
  function clear() {
    revision++;
    clearTimeout(debounce);
    clearInterval(interval);
    deadline = 0;
  }
  function report(e) {
    if (disposed) return;
    clear();
    api('undo').catch(() => {});
    const message = errMsg(e);
    if (get('status')) bar(message);
    else root.innerHTML = note(message);
  }
  function bar(message) {
    get('status').textContent = message;
    get('test').hidden = !!deadline;
    get('keep').hidden = get('undo').hidden = !deadline;
  }
  async function load(message = '') {
    clear();
    const rev = revision;
    const result = await api('list');
    if (disposed || rev !== revision) return;
    screens = result.screens || [];
    profiles = result.profiles || {};
    if (!screens.length || result.playing) {
      root.innerHTML =
        note(
          result.playing
            ? 'Profil en jeu actif. Ferme le jeu pour modifier l’écran.'
            : 'Aucun écran Windows disponible.',
        ) + button('refresh', 'Actualiser');
      return;
    }
    screen = screens.find((s) => s.id === id) || screens.find((s) => s.primary) || screens[0];
    id = screen.id;
    const saved = profiles[game];
    draft = structuredClone(
      saved?.id === id
        ? saved
        : {
            id,
            mode: screen.mode,
            scale: screen.scale,
            colors: screen.colors.map((c) => c[0]),
            rgb: screen.rgb,
          },
    );
    const modes = [...new Set([screen.mode, ...screen.modes].map((v) => v.join(',')))];
    const selector =
      options(
        'screen',
        screens.map((s, i) => [s.id, (s.name || 'Écran ' + (i + 1)) + (s.primary ? ' · principal' : '')]),
        id,
        'Écran',
      ) +
      options(
        'game',
        [['', 'Bureau'], ...S.games.map((g) => [g.id, g.name + (profiles[g.id] ? ' •' : '')])],
        game,
        'Profil',
      ) +
      button('refresh', 'Actualiser') +
      (saved ? button('remove', 'Supprimer le profil') : '');
    const mode = options(
      'mode',
      [...modes.map((m) => [m, label(m.split(','))]), ['custom', 'Personnalisée']],
      modes.includes(draft.mode.join(',')) ? draft.mode.join(',') : 'custom',
      'Résolution et fréquence',
    );
    const fields = ['Largeur', 'Hauteur', 'Fréquence'].map(
      (t, i) =>
        '<input type="number" aria-label="' + t + '" id="display-n' + i + '" value="' + draft.mode[i] + '">',
    );
    const scale =
      screen.scale === skip
        ? ''
        : options(
            'scale',
            [
              [-1, 'Mise à l’échelle de l’écran'],
              [0, 'Conserver les proportions'],
              [1, 'Étirer en plein écran'],
              [2, 'Centrer'],
            ],
            draft.scale,
            'Mise à l’échelle AMD',
          );
    const slider = (key, i, name, lo, hi, step) =>
      row(
        name,
        '<input type="range" aria-label="' +
          name +
          '" data-channel="' +
          key +
          '" data-i="' +
          i +
          '" min="' +
          lo +
          '" max="' +
          hi +
          '" step="' +
          step +
          '" value="' +
          draft[key][i] +
          '"><output>' +
          draft[key][i] +
          '</output>',
      );
    const amd = screen.colors
      .map(([v, lo, hi, step], i) =>
        v === skip
          ? ''
          : slider(
              'colors',
              i,
              ['Luminosité', 'Contraste', 'Saturation / vibrance', 'Teinte', 'Température (K)'][i],
              lo,
              hi,
              step,
            ),
      )
      .join('');
    const rgb = screen.gamma
      ? ['Gamma (%)', 'Rouge', 'Vert', 'Bleu']
          .map((name, i) => slider('rgb', i, name, i ? 65 : 70, i ? 100 : 150, 1))
          .join('')
      : '';
    root.innerHTML =
      '<div class="screen-bar"><span role="status" id="display-status"></span>' +
      (!game ? button('reset', 'Réinitialiser') : '') +
      button('test', 'Tester', true) +
      button('undo', 'Annuler') +
      button('keep', game ? 'Enregistrer le profil' : 'Conserver', true) +
      '</div>' +
      card(
        'Écran et profil',
        '<div class="hf">' +
          selector +
          '</div><div class="hf">' +
          mode +
          scale +
          '</div>' +
          '<div class="hf" id="display-fields">' +
          fields[0] +
          ' × ' +
          fields[1] +
          ' à ' +
          fields[2] +
          ' Hz</div>' +
          (screen.custom ? '' : note('Création AMD indisponible. Utilise un mode accepté par Windows.')) +
          (game ? note('Après confirmation, le bureau revient. Le profil s’applique pendant le jeu.') : ''),
      ) +
      card(
        'Couleurs',
        '<div class="screen-colors"><div>' +
          (amd || note('Couleurs AMD non disponibles sur cet écran.')) +
          '</div><div>' +
          (rgb || note('Gamma et RVB indisponibles dans ce mode.')) +
          '</div></div>',
      );
    get('fields').hidden = get('mode').value !== 'custom';
    bar(message || 'Actuel · ' + label(screen.mode));
  }
  async function preview(op = 'test') {
    clear();
    const rev = revision;
    bar('Test en cours…');
    const result = await api(op, { p: structuredClone(draft) });
    if (disposed || rev !== revision) return;
    deadline = result.until;
    const tick = () => {
      const seconds = Math.ceil((deadline - Date.now()) / 1000);
      if (seconds <= 0) finish('undo').catch(report);
      else bar('Retour automatique dans ' + seconds + ' s');
    };
    interval = setInterval(tick, 250);
    tick();
  }
  async function finish(op, message) {
    clear();
    await api(op);
    if (!disposed)
      await load(message || (op === 'keep' ? (game ? 'Profil enregistré' : 'Réglages conservés') : ''));
  }
  root.onclick = (e) => {
    const action = e.target.closest('button')?.id.slice(8);
    if (!action) return;
    if (['test', 'reset'].includes(action)) preview(action).catch(report);
    else if (['undo', 'keep', 'remove', 'refresh'].includes(action))
      finish(action === 'refresh' ? 'undo' : action).catch(report);
  };
  root.onchange = (e) => {
    const t = e.target;
    if (t === get('game') || t === get('screen')) {
      if (t === get('game')) {
        game = t.value;
        id = profiles[game]?.id || id;
      } else id = Number(t.value);
      finish('undo').catch(report);
    }
  };
  root.oninput = (e) => {
    const t = e.target;
    if (t.dataset.channel) {
      t.nextElementSibling.textContent = t.value;
      draft[t.dataset.channel][Number(t.dataset.i)] = Number(t.value);
      clearTimeout(debounce);
      if (deadline || (draft.mode.join() === screen.mode.join() && draft.scale === screen.scale))
        debounce = setTimeout(() => preview().catch(report), 180);
      return;
    }
    if (t === get('mode')) {
      get('fields').hidden = t.value !== 'custom';
      if (t.value !== 'custom') draft.mode = t.value.split(',').map(Number);
      draft.mode.forEach((v, i) => (get('n' + i).value = v));
    } else if (t === get('scale')) draft.scale = Number(t.value);
    else if (t.type === 'number') draft.mode[Number(t.id.slice(-1))] = Number(t.value);
    else return;
    clear();
    api('undo').catch(report);
    bar('Teste avant de conserver');
  };
  root.innerHTML = note('Détection des écrans…');
  load().catch(report);
  return () => {
    disposed = true;
    clear();
    api('undo').catch(() => {});
  };
}
