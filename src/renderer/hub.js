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
  apps: ['grid', 'Applications'],
  files: ['folder', 'Fichiers'],
  system: ['drive', 'Système'],
  custom: ['palette', 'Préférences'],
};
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
  audio: [],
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
  const values = myrixEQ.curve(S.settings.eqSystem ? 'flat' : preset, custom);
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
      note('Fréquences en Hz · Réglage de −12 à +12 dB avec compensation du gain.') +
      row('Mode système · Equalizer APO', check('eqSystem')) +
      '<div id="eq-help">' +
      eqHelp(s) +
      '</div>',
  );
}
function eqHelp(s) {
  return s.eqSystem
    ? note(
        'Ajoute une fois Myrix-EQ.txt à la configuration de ta sortie dans Equalizer APO avec Include. Myrix met ensuite le fichier à jour. Le filtre interne est suspendu.',
      ) + btn('eqFile', 'Afficher le fichier', 'folder')
    : note(
        'L’égaliseur agit sur les musiques de Myrix. Le mode système nécessite Equalizer APO déjà installé.',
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
            : 'Le replay doit être actif avant la partie.',
        ),
    ) +
    card(
      'Session',
      row('Ne pas déranger dans Myrix', check('dnd')) +
        row('Mode console', check('consoleMode')) +
        flex(btn('full', 'Plein écran • F11'), btn('tab:apps', 'Applications', 'grid')),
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
function controlsAudio(list, quickMode) {
  ui.audio = list;
  return (
    list
      .map((d, i) =>
        quickMode && !d.main
          ? ''
          : `<div class="mix"><small>${{ App: 'Application', Render: 'Sortie', Capture: 'Entrée' }[d.kind]}${d.main ? ' • par défaut' : d.device ? ' • ' + esc(d.device) : ''}</small><b>${esc(d.name)}</b>${!quickMode && !d.main && d.kind !== 'App' ? btn('choose:' + i, 'Utiliser par défaut') : ''}${row('', sliderH('vol:' + i, d.volume) + btn('mute:' + i, d.mute ? 'Réactiver' : 'Muet', null, d.mute))}${!quickMode && d.stereo ? row('G / D', sliderH('bal:' + i, d.balance ?? 0, -100, 100)) : ''}</div>`,
      )
      .join('') || note('Aucun périphérique actif.')
  );
}
async function loadAudio(serial) {
  const dest = $('#mix-main');
  if (!dest) return;
  try {
    const rows = await callPC('mixer');
    if (ui.serial !== serial) return;
    dest.innerHTML = controlsAudio(rows, ui.tab === 'quick');
    if (ui.tab === 'audio') {
      const supported = await callPC('audioAvailable');
      if (ui.serial !== serial) return;
      $('#isolation').innerHTML = supported
        ? sourceOptions(rows)
        : note(
            'La capture par application nécessite une version compatible de Windows et le module audio de Myrix.',
          ) +
          (S.settings.recordApp
            ? row('Source', select('recordApp', [['', 'PC entier'], S.settings.recordApp]))
            : '');
    }
  } catch (e) {
    if (ui.serial === serial) {
      dest.innerHTML = note(errMsg(e));
      if ($('#isolation')) $('#isolation').textContent = 'Sources indisponibles';
    }
  }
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
        ? note((f.fps ?? '—') + ' FPS • ' + f.frame + ' ms • moyenne ' + f.avg + ' • 1 % low ' + (f.low ?? '—'))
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
    const batteries = await callPC('batteries');
    put(
      '#batteries',
      batteries?.map((b) => row(b.name, esc(b.level))).join('') || note('Aucun niveau de batterie transmis.'),
    );
  } else if (ui.tab === 'audio') loadAudio(serial);
  else if (ui.tab === 'screen') await hardware(serial);
  else if (ui.tab === 'apps') {
    const links = await callPC('links');
    put(
      '#links',
      links
        .map((l) =>
          row(
            l.name,
            flex(
              btn('launch:' + l.id, 'Ouvrir', l.type === 'app' ? 'play' : 'folder'),
              btn('remove:' + l.id, 'Détacher'),
            ),
          ),
        )
        .join('') || note('Épingle une application ou un dossier pour le retrouver ici.'),
    );
  } else if (ui.tab === 'files') {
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
        flex(btn('reloadMix', 'Actualiser', 'refresh'), btn('overlay', 'Overlay · ' + s.overlayKey, 'grid')) +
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
            sysButtons({ wifi: 'Wi-Fi', ethernet: 'Ethernet', data: 'Consommation', network: 'Paramètres réseau' }),
        ) +
        card(
          'Stabilité',
          note('Cinq connexions TCP vers 1.1.1.1 sur le port 443. La latence du serveur de jeu peut différer.') +
            btn('ping', 'Tester ma connexion', 'activity', true) +
            '<div id="ping"></div>' +
            note('Téléchargement de test de 10 Mo depuis Cloudflare.') +
            btn('speed', 'Estimer le débit') +
            '<p id="rate"></p>',
        )
      );
    case 'apps':
      return (
        card(
          'Mes raccourcis',
          flex(
            btn('add', 'Ajouter une application', 'plus', true),
            btn('folder', 'Épingler un dossier', 'folder'),
          ) + '<div id="links"></div>',
          true,
        ) +
        card(
          'Services',
          flex(
            ...['Spotify', 'Discord', 'YouTube', 'Netflix', 'Twitch'].map((k) => btn('web:' + k, k, 'external')),
          ),
          true,
        )
      );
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
          ) + note('Les fichiers sont révélés dans l’explorateur Windows. Limite de 500 entrées par dossier.'),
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
      return (
        card(
          'Manettes connectées',
          '<div id="pads"></div><div id="batteries"></div>' +
            btn('rumble', 'Tester les vibrations', 'gamepad') +
            note(
              'Appuie sur un bouton pour connecter la manette. A valide, B revient, LB et RB changent de page, Start ouvre ce panneau.',
            ),
        ) +
        card(
          'Réglages Myrix',
          row('Navigation à la manette', check('gamepad')) +
            row('Zone morte (%)', sliderH('stickZone', s.stickZone, 0, 45)) +
            row(
              'Simulation des axes',
              select(
                'stickBits',
                [8, 9, 10, 12].map((v) => [v, v + ' bits']),
              ),
            ) +
            row(
              'Courbe',
              select('stickCurve', [
                [1, 'Linéaire'],
                [2, 'Précise'],
                [0.5, 'Rapide'],
              ]),
            ) +
            note(
              'Ces réglages concernent la navigation et le test dans Myrix. Ils ne changent pas les entrées des jeux.',
            ) +
            sysButtons({ bluetooth: 'Bluetooth', mouse: 'Souris', keyboard: 'Clavier', rgb: 'Éclairage' }),
        )
      );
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
          row('Durée cible', select('replayDuration', seconds)) +
            note(
              'Active le replay avant de jouer. ' +
                s.replayKey +
                ' sauvegarde les derniers segments terminés. Les réglages s’appliquent au prochain enregistrement.',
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
          note('Raccourcis globaux modifiables dans Réglages › Captures.') +
            row('Overlay en jeu · ' + s.overlayKey, btn('overlay', 'Ouvrir', 'grid')) +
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
        row('Collection', field('collection', g.collection)) +
          row('Volume système (%)', field('volume', p.volume ?? '', 'number')) +
          ['Discord', 'Spotify', 'chrome']
            .map((name) =>
              row(name + ' (%)', field('vol' + name, p.apps?.find((x) => x.name === name)?.volume ?? '', 'number')),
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
          ) + note('Choisis une image du catalogue ou importe ton propre fichier.') +
            (g.art.hero && !isVideo(g.art.hero) ? row('Cadrage du fond à l’accueil', flex(
              btn('frame:fit', 'Image entière', null, fit),
              btn('frame:fill', 'Remplir', null, !fit),
            )) : ''),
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
      case 'settings':
      case 'activity':
        closeHub();
        S.settingsTab = k === 'activity' ? 'activity' : 'system';
        return go('settings');
      case 'os':
      case 'media':
        return callPC(k === 'os' ? 'system' : 'media', { key: v });
      case 'overlay':
        return callPC('openOverlay');
      case 'full':
        closeHub();
        return callPC('fullscreen');
      case 'choose': {
        const d = ui.audio[v],
          serial = ui.serial;
        target.disabled = true;
        const rows = await callPC('mixer', { id: d.id, choose: true });
        if (serial === ui.serial) $('#mix-main').innerHTML = controlsAudio(rows, false);
        return;
      }
      case 'mute': {
        const d = ui.audio[v],
          serial = ui.serial;
        const rows = await callPC('mixer', { id: d.id, mute: !d.mute });
        if (serial === ui.serial) $('#mix-main').innerHTML = controlsAudio(rows, ui.tab === 'quick');
        return;
      }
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
      case 'rumble': {
        const pad = [...navigator.getGamepads()].find(Boolean);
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
      case 'add':
      case 'folder':
        await callPC('add', { folder: k === 'folder' });
        return redraw();
      case 'remove':
        await callPC('remove', { id: v });
        return redraw();
      case 'launch':
        return callPC('open', { id: v });
      case 'web':
        return api['app:openExternal'](
          {
            Spotify: 'https://open.spotify.com',
            YouTube: 'https://www.youtube.com',
            Discord: 'https://discord.com/app',
            Netflix: 'https://www.netflix.com',
            Twitch: 'https://www.twitch.tv',
          }[v],
        );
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
  if (el.type !== 'range') return;
  el.nextElementSibling.textContent = el.value;
  const [k, i] = (el.dataset.hset || '').split(':');
  if (['recordMicGain', 'recordChatGain', 'recordSystemGain'].includes(k)) updateCaptureGain(k, +el.value);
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
    if (['quiet', 'plan', 'duration', 'vertical', 'crf'].includes(k)) return;
    if (k === 'vol' || k === 'bal') {
      const d = ui.audio[i];
      const serial = ui.serial;
      const updated = await callPC('mixer', { id: d.id, [k === 'vol' ? 'volume' : 'balance']: +v });
      const fresh = updated.find((item) => item.id === d.id);
      if (fresh && serial === ui.serial) Object.assign(d, fresh);
      return;
    }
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
    if (k === 'eq' || k === 'eqSystem') {
      setEqualizer(S.settings.eq);
      $('#bands').innerHTML = bands(S.settings);
      $('#eq-help').innerHTML = eqHelp(S.settings);
    }
    if (k === 'recordApp') $('#voice').innerHTML = voiceRows(S.settings);
    if (k === 'hud') await callPC('syncHud');
    if (k === 'consoleMode') flash('Le mode choisi s’appliquera au prochain démarrage.');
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
api.on('video:replay', () =>
  S.rec?.replay ? safe(saveReplay)() : toast('Replay inactif', 'Active-le depuis le centre de contrôle.'),
);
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
function stick(x) {
  const s = S.settings,
    z = s.stickZone / 100,
    r = 2 ** (s.stickBits - 1);
  return Math.round(Math.sign(x) * Math.pow(Math.max(0, Math.abs(x) - z) / (1 - z), s.stickCurve) * r) / r;
}
function moveFocus(dx, dy) {
  const root = hub.open ? hub : $('#layer').innerHTML ? $('#layer') : document;
  const all = $$('button:not(:disabled),input,select', root).filter(
    (t) => t.getClientRects().length && (!t.closest('.page') || t.closest('.page').classList.contains('active')),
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
  if (hub.open && $('#pads'))
    $('#pads').innerHTML =
      pads
        .map(
          (d) =>
            '<h4>' +
            esc(d.id) +
            '</h4>' +
            d.axes
              .slice(0, 4)
              .map(
                (a, i) =>
                  row(['Gauche X', 'Gauche Y', 'Droit X', 'Droit Y'][i], stick(a).toFixed(3)) +
                  bar((stick(a) + 1) * 50),
              )
              .join('') +
            note(
              'Boutons • ' +
                d.buttons
                  .map((b, i) => (b.pressed ? i : null))
                  .filter((n) => n != null)
                  .join(' '),
            ),
        )
        .join('') || note('Aucune manette détectée');
  if (!p || !S.settings.gamepad) return;
  if (p.buttons.some((b) => b.pressed)) document.body.classList.add('pad');
  const down = p.buttons.map((b) => b.pressed),
    press = (i) => down[i] && !padDown[i];
  const x = stick(p.axes[0] || 0),
    y = stick(p.axes[1] || 0);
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
