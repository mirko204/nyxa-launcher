const $ = (q) => document.querySelector(q);
const widgets = {
  sound: ['volume', 'Mélangeur'],
  metrics: ['activity', 'Performances'],
  clips: ['record', 'Captures'],
  music: ['music', 'Musique'],
};
const escapeText = (v) =>
  String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
let layout = {},
  z = 1,
  config = {},
  timer;
function message(text) {
  const note = $('aside');
  note.hidden = false;
  note.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => (note.hidden = true), 3200);
}
function report(e) {
  message(e.message.split('Error: ').pop());
}
const run = (action, arg) => window.panel(action, arg).catch(report);
function button(key, name, label, primary = false, text = '') {
  return `<button data-action="${key}" title="${escapeText(label)}" aria-label="${escapeText(label)}" class="${primary ? 'primary' : ''}">${icon(name)}${text}</button>`;
}
function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}
function draw() {
  const width = innerWidth,
    height = innerHeight,
    pad = clamp(width * 0.025, 10, 40);
  const wide = clamp(width * 0.265, 282, 390),
    x = width - wide - pad;
  const top = 82,
    room = height - top - 18,
    small = width < 610;
  const defaults = {
    sound: [pad, top, wide, Math.min(390, room - 195)],
    music: [pad, top + Math.min(390, room - 195) + 14, wide, 178],
    metrics: [x, top, wide, 268],
    clips: [x, top + 282, wide, 204],
  };
  for (const [id, [dx, dy, dw, dh]] of Object.entries(defaults)) {
    const r = layout[id] || {},
      el = $('#' + id);
    const w = clamp(r.w ?? dw, 268, width - 16),
      h = clamp(r.h ?? dh, 125, room);
    const left = clamp(r.x ?? dx, 8, width - w - 8),
      y = clamp(r.y ?? dy, top, height - h - 8);
    Object.assign(el.style, { left: left + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    el.hidden = r.hidden ?? (small && ['metrics', 'clips'].includes(id));
    $('button[data-action="' + id + '"]').setAttribute('aria-pressed', String(!el.hidden));
  }
}
function persist() {
  draw();
  run('layout', layout);
}
function installWidgets() {
  $('#exit').innerHTML = icon('x');
  $('#reset').innerHTML = icon('refresh');
  $('#exit').onclick = () => run('close');
  $('#reset').onclick = () => {
    layout = {};
    persist();
  };
  for (const [id, [glyph, title]] of Object.entries(widgets)) {
    $('#tabs').insertAdjacentHTML('beforeend', button(id, glyph, title));
    const el = $('#' + id);
    el.insertAdjacentHTML(
      'afterbegin',
      `<header>${icon(glyph)}${title}${button(id, 'minus', 'Masquer ' + title)}</header>`,
    );
    el.insertAdjacentHTML('beforeend', '<div class="handle" title="Redimensionner"></div>');
    el.onpointerdown = (e) => {
      el.style.zIndex = ++z;
      const size = e.target.closest('.handle');
      if (e.button !== 0 || e.target.closest('button') || (!size && !e.target.closest('header'))) return;
      const { x, y, width, height } = el.getBoundingClientRect();
      el.setPointerCapture(e.pointerId);
      el.onpointermove = (move) => {
        const dx = move.clientX - e.clientX,
          dy = move.clientY - e.clientY;
        layout[id] = size
          ? {
              x,
              y,
              w: Math.min(width + dx, innerWidth - x - 8),
              h: Math.min(height + dy, innerHeight - y - 8),
            }
          : { x: x + dx, y: y + dy, w: width, h: height };
        draw();
      };
      el.onlostpointercapture = () => {
        el.onpointermove = null;
        layout[id] = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
        persist();
      };
    };
  }
  $('#transport').innerHTML =
    button('previous', 'previous', 'Piste précédente') +
    button('play', 'playPause', 'Lecture ou pause', true) +
    button('next', 'next', 'Piste suivante');
  window.onresize = draw;
}
const mixerWidget = compactMix.mount($('#outputs'), { call: window.panel, error: report });
const samples = [];
let mode;
async function pulse() {
  $('time').textContent = new Date().toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' });
  const show = !$('#metrics').hidden;
  if (!show && $('#clips').hidden) return;
  const s = await window.panel('pulse', show);
  if (s.issue) message(s.issue);
  if (show) {
    $('#fps').textContent = s.fps ?? '—';
    $('#hint').textContent = s.fps
      ? ''
      : config.fpsEnabled
        ? 'En attente de mesures en jeu'
        : 'Active les FPS dans la barre latérale › Performances';
    if (!s.fps) samples.length = 0;
    else samples.push(s.fps);
    if (samples.length > 42) samples.shift();
    const high = Math.max(1, ...samples);
    $('polyline').setAttribute(
      'points',
      samples
        .map((v, i) => [(i * 170) / Math.max(1, samples.length - 1), 44 - (v * 41) / high].join(','))
        .join(' '),
    );
    $('#usage').innerHTML = [
      ['CPU', s.cpu, s.cpuTemp],
      ['GPU', s.gpu, s.gpuTemp],
      ['RAM', (100 * s.ramUsed) / s.ramTotal],
    ]
      .map(([name, value, temp]) => {
        const v = Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
        return `<div class="stat"><b>${name}</b><i><em style="width:${v || 0}%"></em></i><span>${v === null ? '—' : v + '%'}</span><span>${name === 'RAM' ? (s.ramUsed / 2 ** 30).toFixed(1) + ' Go' : temp > 0 ? Math.round(temp) + ' °C' : '—'}</span></div>`;
      })
      .join('');
  }
  const rec = s.record,
    next = rec ? (rec.replay ? 'Replay' : 'Enregistrement') : 'Prêt';
  $('#status').textContent = rec?.ending ? 'Finalisation…' : next;
  const elapsed = rec ? Math.max(0, Math.floor((Date.now() - rec.started) / 1000)) : 0;
  $('#duration').textContent = rec
    ? Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0')
    : '';
  if (mode !== next) {
    mode = next;
    const shot = button('shot', 'camera', 'Capture d’écran', false, 'Capture');
    const stop = button('stop', 'square', 'Arrêter', !rec?.replay, 'Arrêter');
    const replay = rec?.replay
      ? button('save', 'video', 'Sauvegarder le clip', true, 'Garder les ' + rec.length + ' dernières s')
      : button('replay', 'refresh', 'Activer le replay', true, 'Activer le replay');
    $('#buttons').innerHTML =
      (rec?.replay
        ? replay + stop
        : rec
          ? stop
          : replay + button('record', 'record', 'Enregistrer', false, 'Enregistrer')) + shot;
  }
}
document.onkeydown = (e) => {
  if (e.key === 'Escape') run('close');
};
document.onclick = async (e) => {
  if (e.target === document.body) return run('close');
  const b = e.target.closest('button');
  if (!b) return;
  const key = b.dataset.action;
  if (!key) return;
  if (Object.hasOwn(widgets, key)) {
    const el = $('#' + key);
    layout[key] = { ...layout[key], hidden: !el.hidden };
    el.style.zIndex = ++z;
    persist();
    if (key === 'sound') mixerWidget.refresh();
    return;
  }

  if (['play', 'next', 'previous'].includes(key)) return musicKey(key);
  b.disabled = true;
  try {
    await window.panel(key);
    if (key === 'save') message('Clip enregistré');
    else if (key !== 'shot') message('Commande envoyée');
  } catch (e) {
    report(e);
  } finally {
    b.disabled = false;
  }
};
let spotifyState = null;
async function musicInfo() {
  if ($('#music').hidden) return;
  try {
    spotifyState = await window.panel('spotify', 'now');
    const song = spotifyState?.song;
    $('#song').innerHTML = song?.title
      ? (song.image ? `<img src="${escapeText(song.image)}" alt="">` : '') +
        `<div><b>${escapeText(song.title)}</b><span>${escapeText(song.artist)}</span></div>`
      : '';
  } catch {
    spotifyState = null;
    $('#song').textContent = '';
  }
}
async function musicKey(key) {
  if (!spotifyState) return run('media', key);
  await run('spotify', key === 'play' ? (spotifyState.playing ? 'pause' : 'play') : key);
  setTimeout(musicInfo, 450);
}
musicInfo();
setInterval(musicInfo, 6000);

installWidgets();
window
  .panel('state')
  .then((state) => {
    config = state;
    layout = state.layout;
    if (/^#[a-f0-9]{6}$/i.test(state.accent))
      document.documentElement.style.setProperty('--accent', state.accent);
    draw();
    const tick = () => pulse().catch(report);
    tick();

    setInterval(tick, 1000);
  })
  .catch(report);
