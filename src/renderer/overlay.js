const $ = (q) => document.querySelector(q);
Object.assign(ICONS, {
  volume: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14"/>',
  off: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3"/>',
  music:
    '<path d="M9 17V5l12-2v12"/><ellipse cx="6" cy="17" rx="3" ry="2.5"/><ellipse cx="18" cy="15" rx="3" ry="2.5"/>',
  next: '<path d="M5 5l11 7-11 7zM19 5v14"/>',
  previous: '<path d="M19 5 8 12l11 7zM5 5v14"/>',
  playPause: '<path d="M3 5l10 7-10 7zM16 6v12m5-12v12"/>',
});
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
    sound: [pad, top, wide, Math.min(560, room - 156)],
    music: [pad, top + Math.min(560, room - 156) + 14, wide, 140],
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
let rows = [],
  mixing = false,
  controlsBusy = 0,
  queue = Promise.resolve();
function channel(d) {
  const i = rows.indexOf(d),
    label = escapeText(d.name);
  return `<div class="bar"><button class="${d.mute ? 'muted' : ''}" title="${d.mute ? 'Réactiver' : 'Couper'} · ${label}" data-mute="${i}">${icon(d.mute ? 'off' : d.kind === 'Capture' ? 'mic' : 'volume', 16)}</button><input type="range" min="0" max="100" aria-label="${label}" data-volume="${i}" value="${d.volume}"><output>${d.volume}%</output></div>`;
}
function renderMixer(list) {
  rows = list;
  const group = (kind, title) => {
    const devices = rows.filter((d) => d.kind === kind);
    const active = devices.find((d) => d.main) || devices[0];
    if (!active) return '<p>' + title + ' indisponible</p>';
    return `<small>${title}</small><select aria-label="${title}" data-choose>${devices.map((d) => `<option value="${rows.indexOf(d)}" ${d === active ? 'selected' : ''}>${escapeText(d.name)}</option>`).join('')}</select>${channel(active)}`;
  };
  $('#outputs').innerHTML = group('Render', 'Sortie') + group('Capture', 'Microphone');
  const apps = rows
    .filter((d) => d.kind === 'App')
    .sort((a, b) => Number(/^discord/i.test(b.name)) - Number(/^discord/i.test(a.name)));
  $('#apps').innerHTML =
    '<div class="line"><small>Applications</small>' +
    button('refresh', 'refresh', 'Actualiser') +
    '</div>' +
    (apps.map((d) => '<b>' + escapeText(d.name) + '</b>' + channel(d)).join('') || 'Aucune session audio');
}
async function refresh(force = false) {
  if (
    mixing ||
    controlsBusy ||
    $('#sound').hidden ||
    (!force && $('#sound').contains(document.activeElement))
  )
    return;
  mixing = true;
  try {
    const list = await window.panel('mixer');
    if (
      !controlsBusy &&
      (force || !$('#sound').contains(document.activeElement)) &&
      (!rows.length || JSON.stringify(list) !== JSON.stringify(rows))
    )
      renderMixer(list);
  } catch (e) {
    if (!rows.length)
      $('#outputs').innerHTML = 'Mélangeur indisponible. ' + button('refresh', 'refresh', 'Réessayer');
  } finally {
    mixing = false;
  }
}
function change(d, patch) {
  controlsBusy++;
  queue = queue
    .then(() => window.panel('mixer', { id: d.id, ...patch }))
    .then((list) => {
      if (controlsBusy === 1 && !$('#sound input:active') && !$('#sound select:focus')) {
        const focus = document.activeElement?.dataset.volume;
        renderMixer(list);
        if (focus != null) $('#sound [data-volume="' + focus + '"]')?.focus({ preventScroll: true });
      }
    })
    .catch(report)
    .finally(() => {
      controlsBusy--;
    });
}
$('#sound').oninput = (e) => {
  if (e.target.type === 'range') e.target.nextElementSibling.textContent = e.target.value + '%';
};
$('#sound').onchange = (e) => {
  const t = e.target;
  if (t.matches('select')) {
    t.blur();
    change(rows[t.value], { choose: true });
  } else if (t.matches('input')) change(rows[t.dataset.volume], { volume: +t.value });
};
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
        : 'Active les FPS dans Mon PC › Performances';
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
  if (b.dataset.mute != null) {
    const d = rows[b.dataset.mute];
    b.disabled = true;
    change(d, { mute: !d.mute });
    return queue.finally(() => (b.disabled = false));
  }
  if (!key) return;
  if (Object.hasOwn(widgets, key)) {
    const el = $('#' + key);
    layout[key] = { ...layout[key], hidden: !el.hidden };
    el.style.zIndex = ++z;
    persist();
    if (key === 'sound') refresh(true);
    return;
  }
  if (key === 'refresh') return refresh(true);
  if (['play', 'next', 'previous'].includes(key)) return run('media', key);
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
    refresh();
    setInterval(tick, 1000);
    setInterval(refresh, 6000);
  })
  .catch(report);
