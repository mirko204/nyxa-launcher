/* global S, api, esc, icon, $, $$, setSetting, setGames, toast, closeLayer */
const hub = document.createElement('dialog');
hub.id = 'hub';
document.body.append(hub);
const callPC = (key, args) => api['pc:run'](key, args);
const hubTabs = {
  quick: ['zap', 'Accès rapide'],
  audio: ['activity', 'Son'],
  performance: ['cpu', 'Performances'],
  screen: ['grid', 'Écrans'],
  network: ['refresh', 'Réseau'],
  pad: ['gamepad', 'Périphériques'],
  record: ['video', 'Clips'],
  spotify: ['music', 'Spotify'],
  files: ['folder', 'Fichiers'],
  system: ['drive', 'Système'],
  custom: ['palette', 'Préférences'],
};
const dock = document.createElement('nav');
dock.id = 'pc-dock';
dock.setAttribute('aria-label', 'Barre latérale');
dock.innerHTML = '<div>' +
  Object.entries(hubTabs).map(([key,[glyph,label]]) =>
    '<button data-hub="'+key+'">'+icon(glyph,18)+esc(label)+'</button>').join('') +
  '<footer><span id="pc-net"></span><time id="pc-time"></time></footer></div>';
document.body.append(dock);
dock.onkeydown = e => { if(e.key==='Escape') document.activeElement.blur(); };
dock.onmousedown = e => { if(e.target.closest('button')) e.preventDefault(); };
let disposeDisplay;
const specific = {
  profile: ['gamepad', 'Profil du jeu'],
  art: ['image', 'Visuels du jeu'],
  trim: ['video', 'Exporter en MP4'],
};
const ui = {
  tab: 'quick',
  serial: 0,
  game: null,
  root: 'downloads',
  parts: [],

  history: [],
  ping: [],
  proc: null,
};
const btn = (a, label, ic, primary = false) =>
  `<button type="button" class="hb ${primary ? 'white' : ''}" data-h="${esc(a)}">${ic ? icon(ic, 17) : ''}${esc(label)}</button>`;
const card = (title, body, wide = false) =>
  `<article class="hc ${wide ? 'wide' : ''}"><h3>${esc(title)}</h3>${body}</article>`;
const flex = (...items) => '<div class="hf">' + items.join('') + '</div>';
const note = (x) => '<p class="hint">' + esc(x) + '</p>';
const row = (text, value) => `<div class="hr"><span>${esc(text)}</span>${value}</div>`;
const select = (key, values, val = S.settings[key]) =>
  `<select aria-label="${esc(key)}" data-hset="${key}">${values
    .map((x) => {
      const [v, l] = Array.isArray(x) ? x : [x, x];
      return `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`;
    })
    .join('')}</select>`;
const check = (key, val = S.settings[key]) =>
  `<input type="checkbox" aria-label="${esc(key)}" data-hset="${key}" ${val ? 'checked' : ''}>`;
const sliderH = (key, v, min = 0, max = 100) =>
  `<input type="range" min="${min}" max="${max}" value="${v}" data-hset="${esc(key)}" aria-label="${esc(key)}"><output>${v}</output>`;
const field = (key, value, type = 'text') =>
  `<input type="${type}" id="${key}" value="${esc(value)}" aria-label="${key}" ${type === 'number' ? 'min="0" step="0.1"' : ''}>`;
const sysButtons = (obj) => flex(...Object.entries(obj).map(([k, v]) => btn('os:' + k, v, 'external')));
const seconds = [15, 30, 60, 120, 300, 600].map((n) => [n, n < 60 ? n + ' s' : n / 60 + ' min']);
const modes = [
  ['eco', 'Éco'],
  ['balanced', 'Équilibré'],
  ['game', 'Gaming'],
  ['pro', 'Compétitif'],
];
let graph;
function setEqualizer(preset, custom = S.settings.eqCustom) {
  if (!graph) {
    const ctx = new AudioContext(),
      src = ctx.createMediaElementSource(audioMusic);
    const input = ctx.createGain();
    src.connect(input);
    const nodes = myrixEQ.frequencies.map((f) => {
      const node = ctx.createBiquadFilter();
      node.type = 'peaking';
      node.frequency.value = f;
      node.Q.value = 1.41;
      return node;
    });
    nodes
      .reduce((a, b) => {
        a.connect(b);
        return b;
      }, input)
      .connect(ctx.destination);
    graph = { ctx, nodes, input };
  }
  const values = myrixEQ.curve(S.settings.eqSystem || !S.settings.eqEnabled ? 'flat' : preset, custom);
  graph.nodes.forEach((n, i) => n.gain.setTargetAtTime(values[i], graph.ctx.currentTime, 0.015));
  graph.input.gain.setTargetAtTime(10 ** (myrixEQ.preamp(values) / 20), graph.ctx.currentTime, 0.015);
  graph.ctx.resume().catch(() => {});
}
function bands(s) {
  const curve = myrixEQ.curve(s.eq, s.eqCustom);
  return myrixEQ.frequencies
    .map(
      (f, i) =>
        `<label>${sliderH('band:' + i, curve[i], -12, 12)}<b>${f >= 1000 ? f / 1000 + 'k' : f}</b></label>`,
    )
    .join('');
}
function eqCard(s) {
  return card(
    'Égaliseur · 10 bandes',
    row(
      'Préréglage',
      select('eq', [
        ['flat', 'Neutre'],
        ['fps', 'FPS · Pas'],
        ['music', 'Musique'],
        ['cinema', 'Cinéma'],
        ['bass', 'Basses'],
        ['clear', 'Clarté'],
        ['custom', 'Personnalisé'],
      ]),
    ) +
      '<div id="bands">' +
      bands(s) +
      '</div>' +
      row('Activer', check('eqEnabled')) +
      '<div id="eq-help"></div>',
  );
}
function audioRecorder(s) {
  return card(
    'Mixage des clips',
    row('Enregistrer le son du PC', check('recordSystem')) +
      '<div id="isolation">Lecture des sources…</div>' +
      row('PC ou jeu (%)', sliderH('recordSystemGain', s.recordSystemGain)) +
      '<div id="voice">' +
      voiceRows(s) +
      '</div>' +
      row('Inclure le micro', check('recordMic')) +
      row('Micro (%)', sliderH('recordMicGain', s.recordMicGain)) +
      row('Réduction de bruit et d’écho', check('recordFilter')) +
      note(
        'Les volumes du mixage agissent en direct. Les sources et le filtre changent à la prochaine capture. Une seule piste audio est enregistrée.',
      ),
  );
}
function voiceRows(s) {
  return !s.recordApp
    ? note('Le son du PC inclut toutes les applications audibles sur la sortie capturée.')
    : row('Ajouter Discord au jeu', check('recordChat')) +
        row('Discord (%)', sliderH('recordChatGain', s.recordChatGain));
}
function sourceOptions(list) {
  const current = S.settings.recordApp;
  const names = [
    ...new Set(
      list
        .filter((d) => d.kind === 'App' && d.pid && !/^discord(ptb|canary)?$/i.test(d.name))
        .map((d) => d.name),
    ),
  ];
  if (current && !names.includes(current)) names.unshift([current, current + ' · inactif']);
  const field = select('recordApp', [['', 'PC entier'], ...names]);
  return (
    row('Source audio', field) +
    note(
      'Sélectionne le processus du jeu en cours pour isoler son audio. Si la source manque, l’enregistrement est bloqué.',
    )
  );
}

const audioMusic = new Audio();
audioMusic.loop = true;
function ambience() {
  const music = S.page === 'home' && !S.running.length && !document.hidden && selected()?.music;
  if (!music) {
    audioMusic.pause();
    return;
  }
  if (!graph && S.settings.eq) setEqualizer(S.settings.eq);
  if (audioMusic.src !== music) audioMusic.src = music;
  audioMusic.volume = (S.settings.musicLevel ?? 20) / 100;
  if (audioMusic.paused) audioMusic.play().catch(() => {});
}
function tickClock() {
  $('#pc-time').textContent = new Date().toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' });
  $('#pc-net').classList.toggle('offline', !navigator.onLine);
  ambience();
}
setInterval(tickClock, 1500);
document.addEventListener('visibilitychange', ambience);
function closeHub() {
  if (hub.open) hub.close();
  ui.serial++;
  clearInterval(ui.timer);
  disposeDisplay?.();
  disposeDisplay = null;
  activeMix?.dispose();
  stopMic();
}
hub.oncancel = (e) => {
  e.preventDefault();
  closeHub();
};
hub.onclick = (e) => {
  if (e.target === hub) closeHub();
};
const errMsg = (e) =>
  String(e?.message || e)
    .replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    .slice(0, 200);
function flash(message) {
  if (!hub.open) return toast('Myrix', message);
  const el = $('#hub-note');
  el.textContent = message;
  clearTimeout(ui.flasht);
  ui.flasht = setTimeout(() => (el.textContent = ''), 5500);
}
const safe =
  (fn) =>
  async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      flash(errMsg(e));
    }
  };
const value = (n, unit = '') => (n != null && Number.isFinite(+n) && n >= 0 ? Math.round(n) + unit : '—');
const bytes = (b) => (b > 0 ? fmtSize(b) : '0 Mo');
const bar = (n) => `<div class="meter"><i style="width:${Math.min(100, Math.max(0, +n || 0))}%"></i></div>`;
const metric = (title, val, sub = '') =>
  `<div class="metric"><small>${esc(title)}</small><b>${esc(val)}</b>${sub}</div>`;
function quick() {
  return (
    card('En direct', '<div id="metrics" class="metrics"></div>', true) +
    card(
      'Audio',
      flex(
        ...[
          ['down', '−'],
          ['mute', 'Muet'],
          ['up', '+'],
          ['play', 'Lecture / pause'],
        ].map(([k, v]) => btn('media:' + k, v)),
      ) +
        '<div id="mix-main"></div>' +
        btn('tab:audio', 'Mélangeur', 'activity'),
    ) +
    card(
      'Captures',
      flex(
        btn('shot', 'Photo • ' + S.settings.screenshotKey, 'camera'),
        btn('record', S.rec ? 'Arrêter' : 'Filmer • ' + S.settings.recordKey, 'record'),
        btn('replay', S.rec?.replay ? 'Sauver le replay' : 'Activer le replay', 'video'),
      ) +
        flex(btn('media:previous', 'Piste précédente'), btn('media:next', 'Piste suivante')) +
        note(
          S.rec?.replay
            ? 'Replay actif • ' + S.settings.replayKey + ' pour sauvegarder.'
            : S.settings.autoReplay
              ? 'Démarrage à la détection du jeu.'
              : 'Clips automatiques désactivés.',
        ),
    ) +
    card(
      'Session',
      row('Ne pas déranger dans Myrix', check('dnd')) +
        row('Mode console', check('consoleMode')) +
        flex(btn('full', 'Plein écran • F11'), btn('tab:spotify', 'Spotify', 'music')),
    ) +
    card(
      'PC',
      flex(
        btn('os:lock', 'Verrouiller'),
        btn('os:sleep', 'Veille'),
        btn('os:restart', 'Redémarrer'),
        btn('os:shutdown', 'Éteindre', 'power'),
      ) + note('Une confirmation sera demandée.'),
    )
  );
}
let activeMix;
function loadAudio(serial) {
  const dest = $('#mix-main');
  if (!dest) return;
  activeMix?.dispose();
  let old = '';
  activeMix = compactMix.mount(dest, {
    call: callPC,
    error: (e) => flash(errMsg(e)),
    quick: ui.tab === 'quick',
    alive: () => serial === ui.serial,
    loaded: async (rows) => {
      if (ui.tab !== 'audio') return;
      const names = rows.map((d) => d.name).join('|');
      if (names === old) return;
      old = names;
      const supported = await callPC('audioAvailable').catch(() => false);
      if (ui.serial !== serial) return;
      $('#isolation').innerHTML = supported
        ? sourceOptions(rows)
        : note('Capture isolée indisponible sur ce système.') +
          (S.settings.recordApp
            ? row('Source', select('recordApp', [['', 'PC entier'], S.settings.recordApp]))
            : '');
    },
  });
  if (ui.tab === 'audio') safe(apo)();
}
async function apo(action) {
  const state = await callPC('apo', { action });
  if (!state || !$('#eq-help')) return;
  if (['connect', 'unlink'].includes(action)) {
    await setSetting({ eqSystem: state.linked });
    setEqualizer(S.settings.eq);
  }
  const on = state.linked && S.settings.eqSystem;
  $('#eq-help').innerHTML = state.installed
    ? flex(
        btn(
          'apo:' + (state.linked ? 'unlink' : 'connect'),
          state.linked ? 'Délier' : 'Relier au PC',
          'settings',
          !state.linked,
        ),
        btn('apo:devices', 'Choisir la sortie'),
        btn('eqFile', 'Fichier', 'folder'),
      ) +
      (state.linked ? row('Appliquer au PC', check('eqSystem')) : '') +
      note(on ? 'Profil relié · Vérifie la sortie dans Equalizer APO.' : 'Musique Myrix uniquement.')
    : note('Musique Myrix · Equalizer APO requis pour tout le PC.') +
      flex(
        btn('apo:download', 'Obtenir Equalizer APO', 'external'),
        btn('apo:check', 'Vérifier', 'refresh'),
        btn('eqFile', 'Fichier', 'folder'),
      );
}

let mic;
function stopMic() {
  if (mic) {
    mic.stream.getTracks().forEach((t) => t.stop());
    mic.ctx.close();
    mic = null;
  }
}
async function micTest() {
  if (mic) {
    stopMic();
    return openHub('audio');
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: micOptions(S.settings) });
  if (!hub.open || ui.tab !== 'audio') {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  const ctx = new AudioContext(),
    an = ctx.createAnalyser(),
    src = ctx.createMediaStreamSource(stream),
    gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(an);
  src.connect(gain);
  gain.connect(ctx.destination);
  mic = { ctx, stream, gain };
  const data = new Uint8Array(an.fftSize);
  $('#mic-test').innerHTML =
    btn('mic', 'Arrêter le test') + row('Retour casque', check('hear', false)) + '<div id="level"></div>';
  function draw() {
    if (mic?.ctx !== ctx) return;
    an.getByteTimeDomainData(data);
    $('#level').innerHTML = bar(Math.max(...data) - 128);
    requestAnimationFrame(draw);
  }
  draw();
}
const wave = (vals) =>
  `<div class="history">${vals.map((x) => `<i style="height:${Math.max(2, Math.min(x, 100))}%"></i>`).join('')}</div>`;
async function metrics(serial) {
  const x = await api['sys:stats']();
  if (ui.serial !== serial || !$('#metrics')) return;
  const ram = Math.round((x.ramUsed * 100) / x.ramTotal);
  ui.history.push(x.cpu);
  ui.history = ui.history.slice(-45);
  $('#metrics').innerHTML =
    metric('Processeur', x.cpu + ' %', bar(x.cpu)) +
    metric('Mémoire vive', ram + ' %', bar(ram)) +
    metric('En jeu', S.running.length ? gameById(S.running[0])?.name || 'Actif' : 'Au repos') +
    metric('Connexion', navigator.onLine ? 'En ligne' : 'Hors ligne');
  if ($('#framedata')) {
    const f = await callPC('frames');
    if ($('#framedata') && serial === ui.serial)
      $('#framedata').innerHTML = f
        ? note(
            (f.fps ?? '—') + ' FPS • ' + f.frame + ' ms • moyenne ' + f.avg + ' • 1 % low ' + (f.low ?? '—'),
          )
        : '';
  }
  if ($('#processor'))
    $('#processor').innerHTML =
      note(x.cpuName + ' • ' + x.cores + ' threads') +
      wave(ui.history) +
      note(bytes(x.ramUsed) + ' sur ' + bytes(x.ramTotal) + ' • PC allumé depuis ' + fmtDur(x.uptime * 1000));
}
async function hardware(serial) {
  const hw = await callPC('hardware');
  if (serial !== ui.serial) return;
  const dest = $('#hw');
  if (ui.tab === 'screen')
    dest.innerHTML = hw.monitors
      .map((m, i) =>
        row(
          (m.label || 'Écran ' + (i + 1)) + (m.primary ? ' • principal' : ''),
          esc(
            m.size.width +
              ' × ' +
              m.size.height +
              ' • ' +
              (m.hz || '—') +
              ' Hz • ' +
              Math.round(m.scale * 100) +
              ' %',
          ),
        ),
      )
      .join('');
  else
    dest.innerHTML =
      row('CPU', esc((hw.speed || '—') + ' GHz • ' + value(hw.temperature, ' °C'))) +
      row('RAM', value(hw.ram, ' MHz')) +
      hw.gpu
        .map(
          (g) =>
            '<h4>' +
            esc(g.model) +
            '</h4>' +
            row('Charge GPU', value(g.utilizationGpu, ' %')) +
            row('Température', value(g.temperatureGpu, ' °C')) +
            row(
              'VRAM utilisée / totale',
              value(g.memoryUsed, ' Mo') + ' / ' + value(g.memoryTotal || g.vram, ' Mo'),
            ) +
            row('Puissance', value(g.powerDraw, ' W')) +
            row('Ventilation', value(g.fanSpeed, ' %')),
        )
        .join('') +
      note('— indique une mesure non fournie par le pilote.');
}
async function netInfo(serial) {
  const list = await callPC('network');
  if (serial !== ui.serial) return;
  const speed = (v) => (v < 0 ? '…' : ((v * 8) / 1e6).toFixed(2) + ' Mb/s');
  $('#netlist').innerHTML =
    list.map((n) => row(n.name, esc('↓ ' + speed(n.rx) + '   ↑ ' + speed(n.tx)))).join('') ||
    note('Aucune interface active');
}
async function mount(serial) {
  const live = () => serial === ui.serial;
  const put = (id, v) => {
    if (live() && $(id)) $(id).innerHTML = v;
  };
  if (['performance', 'quick'].includes(ui.tab)) {
    safe(metrics)(serial);
    if (ui.tab === 'quick') loadAudio(serial);
    else safe(hardware)(serial);
    let count = 0;
    ui.timer = setInterval(() => {
      if (!document.hidden) {
        safe(metrics)(serial);
        if (++count % 5 === 0 && ui.tab === 'performance') safe(hardware)(serial);
      }
    }, 2000);
  } else if (ui.tab === 'network') {
    safe(netInfo)(serial);
    ui.timer = setInterval(() => safe(netInfo)(serial), 3000);
  } else if (ui.tab === 'pad') {
    watchSticks(serial);
    const batteries = await callPC('batteries');
    put('#batteries', batteries?.map((b) => row(b.name, esc(b.level))).join('') || '');
  } else if (ui.tab === 'audio') loadAudio(serial);
  else if (ui.tab === 'screen') {
    disposeDisplay = mountDisplay($('#display-panel'));
    await hardware(serial);
  }
  else if (ui.tab === 'spotify') await mountSpotify(serial);
  else if (ui.tab === 'files') {
    const files = await callPC('browse', { root: ui.root, parts: ui.parts });
    if (live()) ui.items = files;
    put(
      '#files',
      files.map((f, i) => btn('file:' + i, f.name, f.folder ? 'folder' : 'external')).join('') ||
        note('Dossier vide.'),
    );
  } else if (ui.tab === 'system') {
    const disks = await callPC('disks');
    put(
      '#disks',
      disks
        .map((d) => row(d.mount, esc(bytes(d.available) + ' libres sur ' + bytes(d.size))) + bar(d.use))
        .join('') + note('Jeux détectés • ' + bytes(S.games.reduce((a, g) => a + (g.sizeBytes || 0), 0))),
    );
  } else if (ui.tab === 'record') {
    const sources = await api['video:sources']();
    put(
      '#sources',
      select('sourceId', [['', 'Écran par défaut'], ...sources.map((s) => [s.id, s.name])], S.sourceId || ''),
    );
  } else if (ui.tab === 'art') {
    const list = await api['art:choices'](ui.game.id);
    put(
      '#choices',
      list
        .map(
          (x, i) =>
            `<div class="choice"><img src="${esc(x.src)}" loading="lazy" alt=""><small>${esc(x.name)}</small>${flex(btn('hero:' + i, 'Fond'), btn('tile:' + i, 'Vignette'))}</div>`,
        )
        .join('') || note('Aucune autre image disponible.'),
    );
  }
}
function content(tab) {
  const s = S.settings,
    g = ui.game;
  switch (tab) {
    case 'quick':
      return quick();
    case 'audio':
      return `<div class="audio-stack">${card(
        'Mélangeur Windows',
        flex(btn('reloadMix', 'Actualiser', 'refresh'), btn('overlay', 'Overlay', 'grid')) +
          '<div id="mix-main">Lecture des volumes…</div>',
      )}
       ${card(
         'Test du microphone',
         note('Branche un casque avant d’activer le retour. Le test reste local.') +
           '<div id="mic-test">' +
           btn('mic', 'Tester le micro', 'activity') +
           '</div>' +
           btn('tone', 'Tester les haut-parleurs') +
           '<h3>Périphérique par défaut</h3>' +
           sysButtons({ audio: 'Son Windows', mixer: 'Routage par application', bluetooth: 'Bluetooth' }),
       )}</div>
       <div class="audio-stack">${eqCard(s)}${audioRecorder(s)}</div>`;

    case 'performance':
      return (
        card('En direct', '<div class="metrics" id="metrics"></div><div id="processor"></div>', true) +
        card('Composants', '<div id="hw">Lecture des capteurs…</div>') +
        card(
          'Alimentation',
          row('Afficher le bandeau en jeu', check('hud')) +
            row('Mesurer les FPS avec PresentMon', check('fpsMonitor')) +
            note(
              'La mesure commence à la prochaine partie détectée. Certaines fenêtres en plein écran exclusif masquent le bandeau.',
            ) +
            '<div id="framedata"></div>' +
            flex(...modes.map(([k, l]) => btn('mode:' + k, l, null, s.powerMode === k))) +
            note(
              'Éco, Équilibré et Gaming demandent les plans Windows économie, équilibré et hautes performances. Compétitif ajoute la réduction des animations de Myrix.',
            ) +
            sysButtons({ power: 'Alimentation', gaming: 'Mode jeu' }) +
            btn('activity', 'Voir mon activité', 'activity'),
        )
      );
    case 'screen':
      return (
        '<div id="display-panel" class="wide"></div>' +
        card(
          'Écrans détectés',
          '<div id="hw"></div>' + row('Luminosité interne', sliderH('brightness', 60, 1)),
          true,
        ) +
        card(
          'Affichage Windows',
          sysButtons({
            display: 'Résolution et disposition',
            hz: 'Fréquence',
            hdr: 'HDR',
            night: 'Éclairage nocturne',
          }),
          true,
        )
      );
    case 'network':
      return (
        card(
          'Trafic en direct',
          '<div id="netlist"></div>' +
            note('Débit utilisé par interface, en mégabits par seconde.') +
            sysButtons({
              wifi: 'Wi-Fi',
              ethernet: 'Ethernet',
              data: 'Consommation',
              network: 'Paramètres réseau',
            }),
        ) +
        card(
          'Stabilité',
          note(
            'Cinq connexions TCP vers 1.1.1.1 sur le port 443. La latence du serveur de jeu peut différer.',
          ) +
            btn('ping', 'Tester ma connexion', 'activity', true) +
            '<div id="ping"></div>' +
            note('Téléchargement de test de 10 Mo depuis Cloudflare.') +
            btn('speed', 'Estimer le débit') +
            '<p id="rate"></p>',
        )
      );
    case 'spotify':
      return spotifyPage();
    case 'files':
      return (
        card(
          'Dossiers',
          flex(
            ...Object.entries({
              documents: 'Documents',
              downloads: 'Téléchargements',
              music: 'Musique',
              videos: 'Vidéos',
              pictures: 'Images',
              desktop: 'Bureau',
            }).map(([k, v]) => btn('root:' + k, v, 'folder', ui.root === k)),
          ) +
            note('Les fichiers sont révélés dans l’explorateur Windows. Limite de 500 entrées par dossier.'),
          true,
        ) +
        card(
          [ui.root, ...ui.parts].join(' / '),
          (ui.parts.length ? btn('parent', 'Remonter', 'arrowLeft') : '') + '<div id="files"></div>',
          true,
        )
      );
    case 'system':
      return (
        card(
          'Stockage',
          '<div id="disks"></div>' +
            sysButtons({
              storage: 'Nettoyage Windows',
              apps: 'Désinstaller un logiciel',
              startup: 'Démarrage',
              update: 'Windows Update',
            }),
        ) +
        card(
          'Processus',
          flex(
            btn('proc', 'Voir les 20 plus gourmands', 'cpu'),
            btn('os:taskmgr', 'Gestionnaire des tâches', 'external'),
          ) + '<div id="proc"></div>',
        )
      );
    case 'pad':
      return padOptions();
    case 'record':
      return (
        card(
          'Source et qualité',
          row('Source', '<div id="sources">…</div>') +
            row('Hauteur maximale', select('quality', [720, 1080, 1440, 2160])) +
            row('Images/s demandées', select('fps', [30, 60, 120])) +
            row('Débit vidéo (Mb/s)', sliderH('bitrate', s.bitrate, 4, 50)) +
            row(s.recordApp ? 'Son du jeu · ' + s.recordApp : 'Son du PC entier', check('recordSystem')) +
            btn('tab:audio', 'Mixage des clips', 'activity') +
            row('Microphone', check('recordMic')) +
            row('Réduction de bruit micro', check('recordFilter')) +
            note(
              'WebM • La qualité réelle dépend de la source. Une fenêtre sélectionnée limite la vidéo uniquement.',
            ),
        ) +
        card(
          'Replay instantané',
          row('Automatique en jeu', check('autoReplay')) +
            row('Durée cible', select('replayDuration', seconds)) +
            note(
              s.replayKey +
                ' · Garder les dernières secondes. La source sélectionnée est capturée tant que le jeu est détecté.',
            ) +
            flex(
              btn('replay', S.rec?.replay ? 'Sauvegarder' : 'Activer le replay', 'video', true),
              btn('record', S.rec ? 'Arrêter' : 'Filmer', 'record'),
              btn('shot', 'Capture', 'camera'),
            ) +
            note(
              'Environ ' +
                Math.ceil((s.bitrate * s.replayDuration) / 8) +
                ' Mo temporaires pour cette durée. Fermer la fenêtre réduit Myrix pendant la capture.',
            ),
        )
      );
    case 'padtest':
      return '';
    case 'custom':
      return (
        card(
          'Démarrage',
          row('Mode console', check('consoleMode')) +
            row('Lancer avec Windows', check('openAtLogin')) +
            row('Réduire au lancement du jeu', check('minimizeOnLaunch')) +
            row('Animations réduites', check('reduceMotion')) +
            row('Volume des musiques', sliderH('musicLevel', s.musicLevel)) +
            row('Opacité des panneaux', sliderH('glass', s.glass, 45, 95)),
        ) +
        card(
          'Commandes',
          row('Overlay en jeu', flex(btn('changeOverlay', s.overlayKey, 'keyboard'),btn('overlay', 'Ouvrir', 'grid'))) +
            row('Replay', esc(s.replayKey)) +
            row('Plein écran', 'F11') +
            btn('reset', 'Rétablir les réglages visuels') +
            btn('settings', 'Tous les paramètres', 'settings'),
        )
      );
    case 'profile': {
      const p = g.pc || {};
      return card(
        g.name,
        row('Temps de jeu · ' + (g.timeSource || 'Myrix'), flex('<b id="game-duration">'+esc(fmtDur(g.playMs))+'</b>', btn('setTime', 'Corriger', 'clock'))) +
          '<div id="time-form" hidden>' +
          row('Total actuel',flex(field('game-hours', Math.floor(g.playMs/3600000),'number'),'h',field('game-minutes', Math.floor(g.playMs/60000)%60,'number'),'min')) +
          note('Recopie le total affiché par ta plateforme. Myrix ajoutera seulement les prochaines sessions.') +
          flex(btn('applyTime','Valider','check',true),btn('resetTime','Revenir au suivi automatique','refresh'))+'</div>'+
          row('Collection', field('collection', g.collection)) +
          row('Volume système (%)', field('volume', p.volume ?? '', 'number')) +
          ['Discord', 'Spotify', 'chrome']
            .map((name) =>
              row(
                name + ' (%)',
                field('vol' + name, p.apps?.find((x) => x.name === name)?.volume ?? '', 'number'),
              ),
            )
            .join('') +
          row('Alimentation', select('plan', [['', 'Inchangée'], ...modes], p.plan || '')) +
          row('Silence Myrix', check('quiet', p.quiet)) +
          row('Replay si activé', select('duration', [['', 'Durée globale'], ...seconds], p.duration || '')) +
          note(
            'Vide pour garder le niveau actuel. Les applications doivent déjà produire du son au démarrage du jeu. Myrix restaure le volume et le mode à la fin du jeu détecté, sauf changement manuel.',
          ) +
          flex(
            btn('saveprofile', 'Enregistrer', 'check', true),
            btn('music', 'Musique d’accueil', 'play'),
            g.music ? btn('unmusic', 'Retirer la musique') : '',
            btn('first', 'Placer en tête'),
            btn('uninstall', 'Désinstaller…', 'external'),
          ),
        true,
      );
    }
    case 'art': {
      const fit = g.art.frame !== 'fill';
      return (
        card(
          g.name,
          flex(
            btn('pick:hero', 'Fond ou vidéo', 'image'),
            btn('pick:tile', 'Vignette', 'grid'),
            btn('pick:logo', 'Logo', 'sparkles'),
            btn('refreshart', 'Actualiser', 'refresh'),
            btn('resetart', 'Réinitialiser'),
          ) +
            note('Choisis une image du catalogue ou importe ton propre fichier.') +
            (g.art.hero && !isVideo(g.art.hero)
              ? row(
                  'Cadrage du fond à l’accueil',
                  flex(
                    btn('frame:fit', 'Image entière', null, fit),
                    btn('frame:fill', 'Remplir', null, !fit),
                  ),
                )
              : ''),
          true,
        ) + '<div id="choices" class="wide"></div>'
      );
    }
    case 'trim':
      return card(
        ui.clip.name,
        `<video id="preview" src="${esc(ui.clip.url)}" controls></video>` +
          row('Début (s)', field('from', 0, 'number')) +
          row('Fin (s)', field('to', '', 'number')) +
          row('Recadrer en 9:16 centré', check('vertical', false)) +
          row(
            'Qualité',
            select(
              'crf',
              [
                [23, 'Normale'],
                [18, 'Haute'],
              ],
              23,
            ),
          ) +
          btn('export', 'Créer une copie MP4', 'video', true),
        true,
      );
  }
}
function openHub(tab = 'quick', game) {
  if (game) ui.game = game;
  const serial = ++ui.serial;
  ui.tab = tab;
  clearInterval(ui.timer);
  disposeDisplay?.();
  disposeDisplay = null;
  activeMix?.dispose();
  stopMic();
  closeLayer();
  hub.innerHTML = `<div class="sheet"><aside><strong>MYRIX</strong>${Object.entries(hubTabs)
    .map(([k, [i, label]]) => btn('tab:' + k, label, i, k === tab))
    .join(
      '',
    )}</aside><section><header><h2>${(hubTabs[tab] || specific[tab])[1]}</h2>${btn('exit', 'Fermer', 'x')}</header><div class="bodyH">${content(tab)}</div></section><div id="hub-note" role="status"></div></div>`;
  if (!hub.open) hub.showModal();
  if (tab === 'quick') hub.classList.add('quick');
  else hub.classList.remove('quick');
  if (tab === 'trim')
    $('#preview').onloadedmetadata = (e) => {
      if (Number.isFinite(e.target.duration)) $('#to').value = e.target.duration.toFixed(2);
    };
  safe(mount)(serial);
}
hub.addEventListener(
  'click',
  safe(async (e) => {
    const target = e.target.closest('[data-h]');
    if (!target) return;
    const [k, v] = target.dataset.h.split(':'),
      g = ui.game;
    const redraw = () => openHub(ui.tab);
    const save = async (patch) => {
      await setGames(await api['games:override'](g.id, patch));
      ui.game = gameById(g.id);
      ambience();
    };
    switch (k) {
      case 'tab':
        return openHub(v);
      case 'exit':
        return closeHub();
      case 'changeOverlay': {
        closeHub();
        S.settingsTab = 'system';
        go('settings');
        const button = $('#page-settings [data-key="overlayKey"]');
        button.scrollIntoView({block:'center'});
        button.click();
        return;
      }
      case 'settings':
      case 'activity':
        closeHub();
        S.settingsTab = k === 'activity' ? 'activity' : 'system';
        return go('settings');
      case 'os':
      case 'media':
        return callPC(k === 'os' ? 'system' : 'media', { key: v });
      case 'sp':
        return spotifyAction(v);
      case 'overlay':
        return callPC('openOverlay');
      case 'full':
        closeHub();
        return callPC('fullscreen');
      case 'apo':
        return apo(v);
      case 'eqFile':
        return callPC('eqFile');
      case 'reloadMix':
        return loadAudio(ui.serial);
      case 'tone':
        return beep(640);
      case 'mic':
        return micTest();
      case 'mode':
        await callPC('plan', { key: v });
        await setSetting({ powerMode: v, reduceMotion: v === 'pro' || v === 'eco' });
        return redraw();
      case 'shot':
        closeHub();
        await new Promise((r) => setTimeout(r, 350));
        return api['captures:screenshot']();
      case 'record':
      case 'replay':
        if (k === 'replay' && S.rec?.replay) return saveReplay();
        if (k === 'replay' && S.rec) return flash('Arrête l’enregistrement actuel.');
        closeHub();
        return toggleRecording(k === 'replay');
      case 'testReset':
        newTest();
        return padUpdate('clear');
      case 'bothBits':
        return editPad('bothBits', null, v);
      case 'padReset':
        return editPad('padReset');
      case 'padHideDriver':
        return api['app:openExternal']('https://github.com/nefarius/HidHide/releases/latest');
      case 'padDriver':
        return api['app:openExternal']('https://github.com/nefarius/ViGEmBus/releases/tag/v1.22.0');
      case 'padToggle':
        return padUpdate(padStatus.active || padStatus.pending ? 'stop' : 'start');
      case 'rumble': {
        const pad = navigator.getGamepads()[selectedPad];
        if (!pad?.vibrationActuator) return flash('Vibrations indisponibles');
        return pad.vibrationActuator.playEffect('dual-rumble', {
          duration: 350,
          strongMagnitude: 0.45,
          weakMagnitude: 0.5,
        });
      }
      case 'speed': {
        target.disabled = true;
        try {
          const rate = await callPC('speed');
          if (target.isConnected) $('#rate').textContent = rate + ' Mb/s • débit descendant estimé';
        } finally {
          target.disabled = false;
        }
        return;
      }
      case 'ping': {
        target.disabled = true;
        const x = await callPC('ping');
        target.disabled = false;
        if (!target.isConnected) return;
        ui.ping.push(x);
        ui.ping = ui.ping.slice(-6);
        $('#ping').innerHTML = ui.ping
          .map((list) => {
            const ok = list.filter((n) => n != null);
            return note(
              ok.length
                ? Math.round(ok.reduce((a, b) => a + b) / ok.length) +
                    ' ms en moyenne • variation ' +
                    (Math.max(...ok) - Math.min(...ok)) +
                    ' ms • ' +
                    (5 - ok.length) +
                    ' échec(s)'
                : 'Hors connexion ou test bloqué',
            );
          })
          .join('');
        return;
      }
      case 'proc': {
        const procs = await callPC('processes');
        if (target.isConnected)
          $('#proc').innerHTML = procs.map((p) => row(p.name, esc(bytes(p.memRss * 1024)))).join('');
        return;
      }
      case 'root':
        ui.root = v;
        ui.parts = [];
        return redraw();
      case 'parent':
        ui.parts.pop();
        return redraw();
      case 'file': {
        const f = ui.items[v];
        if (f.folder) {
          ui.parts.push(f.name);
          return redraw();
        }
        return callPC('reveal', { root: ui.root, parts: [...ui.parts, f.name] });
      }
      case 'reset':
        await setSetting({
          blur: 28,
          dim: 72,
          accent: '#a855f7',
          background: 'game',
          glass: 75,
          reduceMotion: false,
        });
        return redraw();
      case 'setTime':
        $('#time-form').hidden = !$('#time-form').hidden;
        return;
      case 'resetTime':
      case 'applyTime': {
        const h = $('#game-hours').value, m = $('#game-minutes').value;
        if(k==='applyTime' && (!/^\d+$/.test(h)||!/^\d+$/.test(m)||+m>59||+h*60 + (+m)>60000000))
          return flash('Entre des heures entières et de 0 à 59 minutes.');
        await setGames(await api['games:time'](g.id,k==='resetTime'?null:+h*60 + (+m)));
        ui.game=gameById(g.id);
        $('#time-form').hidden=true;
        const rowTime=$('#time-form').previousElementSibling;
        rowTime.firstElementChild.textContent='Temps de jeu · '+ui.game.timeSource;
        $('#game-duration').textContent=fmtDur(ui.game.playMs);
        $('#game-hours').value=Math.floor(ui.game.playMs/3600000);
        $('#game-minutes').value=Math.floor(ui.game.playMs/60000)%60;
        return flash('Temps de jeu actualisé');
      }
      case 'saveprofile': {
        const apps = ['Discord', 'Spotify', 'chrome']
          .filter((name) => $('#vol' + name).value !== '')
          .map((name) => ({ name, volume: Number($('#vol' + name).value) }));
        if (apps.some((a) => !Number.isInteger(a.volume) || a.volume > 100 || a.volume < 0))
          return flash('Les volumes doivent être entre 0 et 100.');
        const volume = $('#volume').value;
        if (volume !== '' && (!Number.isInteger(+volume) || +volume < 0 || +volume > 100))
          return flash('Choisis un volume entre 0 et 100.');
        await save({
          collection: $('#collection').value.trim().slice(0, 40),
          pc: {
            apps,
            volume: volume === '' ? null : +volume,
            plan: $('[data-hset=plan]').value,
            quiet: $('[data-hset=quiet]').checked,
            duration: +$('[data-hset=duration]').value,
          },
        });
        closeHub();
        return toast('Profil enregistré', g.name);
      }
      case 'uninstall':
        return callPC('uninstall', { id: g.id });
      case 'first':
        await setSetting({
          order: [
            g.id,
            ...visibleGames()
              .map((x) => x.id)
              .filter((id) => id !== g.id),
          ],
          sort: 'manual',
        });
        return closeHub();
      case 'music':
      case 'unmusic': {
        const music = k === 'music' ? await callPC('music', { id: g.id }) : null;
        if (music || k === 'unmusic') await save({ music });
        return redraw();
      }
      case 'frame': {
        await save({ frame: v === 'fill' ? 'fill' : 'fit' });
        updateBackground();
        closeHub();
        return;
      }
      case 'pick':
      case 'hero':
      case 'tile':
      case 'refreshart':
      case 'resetart': {
        target.disabled = true;
        const list = await (k === 'pick'
          ? api['games:pickImage'](g.id, v)
          : k === 'resetart'
            ? api['games:resetImages'](g.id)
            : k === 'refreshart'
              ? api['art:refresh'](g.id)
              : api['art:set'](g.id, +v, k));
        target.disabled = false;
        if (list) {
          bgCurrent = null;
          await setGames(list);
          updateBackground();
          if (k === 'refreshart') return redraw();
          closeHub();
        }
        return;
      }
      case 'export': {
        const path = ui.clip.path;
        target.disabled = true;
        target.textContent = 'Export en cours…';
        try {
          await api['video:export'](
            path,
            $('#from').value,
            $('#to').value,
            $('[data-hset=vertical]').checked,
            +$('[data-hset=crf]').value,
          );
          if (target.isConnected) closeHub();
        } finally {
          target.disabled = false;
          target.textContent = 'Créer une copie MP4';
        }
        return;
      }
    }
  }),
);
hub.addEventListener('input', (e) => {
  const el = e.target;
  if (el.type !== 'range' || !el.dataset.hset) return;
  el.nextElementSibling.textContent = el.value;
  const [k, i] = (el.dataset.hset || '').split(':');
  if (['recordMicGain', 'recordChatGain', 'recordSystemGain'].includes(k)) updateCaptureGain(k, +el.value);
  if (k === 'padZone') {
    el.closest('article').querySelector('canvas').dataset.zone = el.value;
  }
  if (k === 'band') {
    const values = myrixEQ.curve(S.settings.eq, S.settings.eqCustom);
    values[i] = +el.value;
    setEqualizer('custom', values);
  }
});
hub.addEventListener(
  'change',
  safe(async (e) => {
    const t = e.target;
    if (!t.dataset.hset) return;
    const [k, i] = t.dataset.hset.split(':'),
      v = t.type === 'checkbox' ? t.checked : t.value;
    if (k.startsWith('pad')) {
      await editPad(k, i, v);
      if (k === 'padZone') delete t.closest('article').querySelector('canvas').dataset.zone;
      return;
    }
    if (['quiet', 'plan', 'duration', 'vertical', 'crf'].includes(k)) return;
    if (k === 'band') {
      const values = myrixEQ.curve(S.settings.eq, S.settings.eqCustom);
      values[i] = +v;
      await setSetting({ eq: 'custom', eqCustom: values });
      $('#hub [data-hset="eq"]').value = 'custom';
      setEqualizer('custom');
      return;
    }
    if (k === 'brightness') return callPC(k, { value: +v });
    if (k === 'hear') {
      if (mic) mic.gain.gain.value = v ? 0.4 : 0;
      return;
    }
    if (k === 'sourceId') S.sourceId = v;
    else await setSetting({ [k]: typeof S.settings[k] === 'number' ? Number(v) : v });
    if (k === 'eq' || k === 'eqSystem' || k === 'eqEnabled') {
      setEqualizer(S.settings.eq);
      $('#bands').innerHTML = bands(S.settings);
      await apo();
    }
    if (k === 'recordApp') $('#voice').innerHTML = voiceRows(S.settings);
    if (k === 'stickExclusive' || k === 'stickAuto') await padUpdate();
    if (k === 'hud') await callPC('syncHud');
    if (k === 'consoleMode') flash('Le mode choisi s’appliquera au prochain démarrage.');
    if (
      [
        'autoReplay',
        'sourceId',
        'replayDuration',
        'bitrate',
        'fps',
        'quality',
        'recordApp',
        'recordChat',
        'recordFilter',
        'recordMic',
        'recordSystem',
      ].includes(k)
    )
      resetAuto();
    if (k === 'replayDuration' || k === 'bitrate') openHub('record');
  }),
);
api.on('pc:gaming', (on) => {
  document.body.classList.toggle('ingame', on);
  $$('#bg video').forEach((v) => (on ? v.pause() : v.play().catch(() => {})));
  ambience();
});
api.on('pc:sessions', (list) => {
  S.sessions = list;
  const entry = list.filter((s) => !S.running.includes(s.gameId) || s.end).sort((a, b) => b.end - a.end)[0];
  if (entry?.metrics)
    toast(
      'Bilan • ' + fmtDur(entry.end - entry.start),
      'CPU moyen ' + entry.metrics.cpu + ' % · RAM max ' + entry.metrics.ram + ' %',
    );
});
api.on('video:replay', safe(clipKey));
api.on('video:error', () => {
  if (S.rec?.recorder.state === 'recording') S.rec.recorder.stop();
  flash('La capture vidéo a été interrompue.');
});
function saveReplay() {
  return api['video:save']().then(() => flash('Replay enregistré'));
}
document.addEventListener(
  'click',
  (e) => {
    const item = e.target.closest('[data-hub]');
    if (item) {
      if (item.dataset.hub === 'trim') ui.clip = S.capOpen;
      openHub(item.dataset.hub);
    }
    const menu = e.target.closest('[data-game-hub]');
    if (menu) openHub(menu.dataset.gameHub, gameById(S.menuGame));
  },
  true,
);
document.addEventListener(
  'keydown',
  (e) => {
    if (listeningKey && !hub.open) return;
    if (hub.open) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeHub();
      }
      e.stopPropagation();
      return;
    }
    if (e.key === 'F11') {
      e.preventDefault();
      callPC('fullscreen');
    }
    if (e.key === 'Enter' && e.target.closest('button')) e.stopPropagation();
  },
  true,
);
document.addEventListener('contextmenu', (e) => {
  const t = e.target.closest('[data-lib-open],[data-select]');
  if (!t) return;
  e.preventDefault();
  gameMenu(t.dataset.libOpen || t.dataset.select, t);
});
let dragId;
document.addEventListener('dragstart', (e) => {
  dragId = e.target.closest('[data-select]')?.dataset.select;
  if (dragId) e.dataTransfer.setData('text/plain', dragId);
});
document.addEventListener('dragover', (e) => {
  if (dragId && e.target.closest('[data-select]')) e.preventDefault();
});
document.addEventListener('drop', (e) => {
  const end = e.target.closest('[data-select]')?.dataset.select;
  if (!dragId || !end || dragId === end) return;
  e.preventDefault();
  const ids = visibleGames().map((x) => x.id);
  const at = ids.indexOf(end);
  ids.splice(ids.indexOf(dragId), 1);
  ids.splice(at, 0, dragId);
  setSetting({ order: ids, sort: 'manual' });
});
document.addEventListener('dragend', () => (dragId = null));
let padDown = [],
  lastPad = 0;
function moveFocus(dx, dy) {
  const root = hub.open ? hub : $('#layer').innerHTML ? $('#layer') : document;
  const all = $$('button:not(:disabled),input,select', root).filter(
    (t) =>
      t.getClientRects().length && (!t.closest('.page') || t.closest('.page').classList.contains('active')),
  );
  const from = document.activeElement;
  if (!all.includes(from)) return (root.querySelector('.tab.selected') || all[0])?.focus();
  if (dx && from.type === 'range') {
    dx > 0 ? from.stepUp() : from.stepDown();
    for (const ev of ['input', 'change']) from.dispatchEvent(new Event(ev, { bubbles: true }));
    return;
  }
  if (dx && from.tagName === 'SELECT') {
    from.selectedIndex = Math.min(from.options.length - 1, Math.max(0, from.selectedIndex + dx));
    from.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  const a = from.getBoundingClientRect();
  let best = Infinity,
    dest;
  for (const t of all) {
    const b = t.getBoundingClientRect(),
      x = b.x + b.width / 2 - a.x - a.width / 2,
      y = b.y + b.height / 2 - a.y - a.height / 2,
      along = x * dx + y * dy,
      cross = Math.abs(x * dy - y * dx);
    if (along > 3 && along + cross * 3 < best) {
      best = along + cross * 3;
      dest = t;
    }
  }
  if (dest) {
    dest.focus();
    dest.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (dest.dataset.select) selectGame(dest.dataset.select);
  }
}
setInterval(() => {
  if (!document.hasFocus() || !navigator.getGamepads) return;
  const pads = [...navigator.getGamepads()].filter(Boolean),
    p = pads[0];
  if (hub.open && ui.tab === 'pad') {
    padDown = p?.buttons.map((b) => b.pressed) || [];
    return;
  }
  if (!p || !S.settings.gamepad) return;
  if (p.buttons.some((b) => b.pressed)) document.body.classList.add('pad');
  const down = p.buttons.map((b) => b.pressed),
    press = (i) => down[i] && !padDown[i];
  const [x, y] = padStatus.exclusive ? p.axes : controls.pair(p.axes[0] || 0, p.axes[1] || 0, controls.profile(S.settings, S.running[0])[0]);
  if (press(9)) hub.open ? closeHub() : openHub();
  else if (press(1)) hub.open ? closeHub() : $('#layer').innerHTML ? closeLayer() : go('home');
  else if (press(0)) {
    const t = document.activeElement;
    if (t?.dataset.select) launch(t.dataset.select);
    else if (t && t !== document.body) t.click();
    else if (!hub.open && S.page === 'home' && selected()) launch(selected().id);
  } else if (hub.open && (press(4) || press(5))) {
    const tabs = Object.keys(hubTabs);
    openHub(tabs[(tabs.indexOf(ui.tab) + (press(4) ? -1 : 1) + tabs.length) % tabs.length]);
  } else if (!hub.open && (press(4) || press(5)))
    go(NAV[(NAV.findIndex((n) => n[0] === S.page) + (press(4) ? -1 : 1) + NAV.length) % NAV.length][0]);
  else if (Date.now() > lastPad) {
    const dx = down[14] ? -1 : down[15] ? 1 : Math.abs(x) > 0.55 ? Math.sign(x) : 0,
      dy = down[12] ? -1 : down[13] ? 1 : Math.abs(y) > 0.55 ? Math.sign(y) : 0;
    if (dx || dy) {
      moveFocus(dx, dx ? 0 : dy);
      lastPad = Date.now() + 200;
    }
  }
  padDown = down;
}, 75);

document.addEventListener('pointerdown', () => document.body.classList.remove('pad'));
hub.addEventListener(
  'error',
  (e) => {
    if (e.target.closest?.('.choice')) e.target.closest('.choice').remove();
  },
  true,
);
