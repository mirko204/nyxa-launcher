/* global icon, t, setLang */
const api = window.myrix;

const S = {
  settings: {},
  profile: {},
  sessions: [],
  notifications: [],
  games: [],
  running: [],
  captureDefaults: [],
  version: '',
  page: 'home',
  prevPage: 'home',
  settingsTab: 'activity',
  selectedId: null,
  libFilter: 'all',
  libSearch: '',
  capFilter: 'all',
  captures: null,
  actRange: 'week',
  desc: {},
  rec: null,
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

/* ---------------- Formats ---------------- */

function fmtDur(ms, short = false) {
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (short || !r) return `${h.toLocaleString(S.settings.language)} h`;
  return `${h} h ${String(r).padStart(2, '0')}`;
}
function fmtSize(b) {
  if (!b) return null;
  const go = b / 1024 ** 3;
  return go >= 1
    ? `${go.toFixed(go >= 10 ? 0 : 1)} ${t('unit.gb')}`
    : `${Math.round(b / 1024 ** 2)} ${t('unit.mb')}`;
}
function startOfDay(d = Date.now()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}
function fmtWhen(ts) {
  if (!ts) return t('when.never');
  const days = Math.round((startOfDay() - startOfDay(ts)) / 86400000);
  if (days <= 0) return t('when.today');
  if (days === 1) return t('when.yesterday');
  if (days < 7) return t('when.daysAgo', { n: days });
  return new Date(ts).toLocaleDateString(S.settings.language, {
    day: 'numeric',
    month: 'short',
    year: days > 300 ? 'numeric' : undefined,
  });
}
function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString(S.settings.language, { hour: '2-digit', minute: '2-digit' });
}

const PLATFORMS = {
  steam: 'Steam',
  epic: 'Epic Games',
  riot: 'Riot Games',
  ubisoft: 'Ubisoft',
  gog: 'GOG',
  battlenet: 'Battle.net',
  ea: 'EA',
  rockstar: 'Rockstar',
  custom: 'custom',
};
const platName = (p) => (p === 'custom' ? t('plat.custom') : PLATFORMS[p] || p);

/* ---------------- Jeux ---------------- */

function visibleGames() {
  const s = S.settings;
  let list = S.games.filter((g) => !g.hidden && (!s.hideNeverPlayed || g.playMs > 0 || g.favorite));
  if (s.sort === 'manual') {
    const ranks = new Map((s.order || []).map((id, i) => [id, i]));
    return list.sort((a, b) => (ranks.get(a.id) ?? 1e6) - (ranks.get(b.id) ?? 1e6));
  }
  const by = {
    recent: (a, b) => b.lastPlayed - a.lastPlayed || a.name.localeCompare(b.name),
    time: (a, b) => b.playMs - a.playMs || a.name.localeCompare(b.name),
    az: (a, b) => a.name.localeCompare(b.name),
    size: (a, b) => (b.sizeBytes || 0) - (a.sizeBytes || 0),
  }[s.sort || 'recent'];
  list = list.sort(by);
  // Les favoris passent devant
  return [...list.filter((g) => g.favorite), ...list.filter((g) => !g.favorite)];
}
const gameById = (id) => S.games.find((g) => g.id === id);
const selected = () => gameById(S.selectedId) || visibleGames()[0] || null;

function hue(str) {
  let h = 0;
  for (const c of str) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
// Fond d'un jeu (visuel officiel horizontal), ou un dégradé à ses couleurs s'il n'en a pas
function artBg(g) {
  const src = g.art.thumb || g.art.hero;
  if (src)
    return `<img class="art-bg" src="${esc(src)}" data-gen="${esc(g.id)}" decoding="async" draggable="false" alt="">`;
  const h = hue(g.name);
  return `<span class="art-bg gen" style="background:radial-gradient(120% 140% at 80% 10%,hsl(${h} 70% 42%),transparent 60%),linear-gradient(135deg,hsl(${(h + 50) % 360} 60% 22%),#0b0714)"></span>`;
}
function artLogo(g, cls = 'art-logo') {
  return g.art.logo
    ? `<img class="${cls}" src="${esc(g.art.logo)}" data-logo-text="${esc(g.name)}" decoding="async" draggable="false" alt="${esc(g.name)}">`
    : `<span class="${cls} as-text">${esc(g.name)}</span>`;
}
function gameIcon(g) {
  return `<div class="game-ico">${artBg(g)}</div>`;
}

// Les images apparaissent en fondu une fois chargées
document.addEventListener('load', (e) => e.target.tagName === 'IMG' && e.target.classList.add('ok'), true);

// Image cassée : on essaie l'image de secours, puis une jaquette générée
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (img.tagName !== 'IMG') return;
    if (img.dataset.fb) {
      const [next, ...rest] = img.dataset.fb.split('|');
      img.dataset.fb = rest.join('|');
      img.src = next;
      return;
    }
    if (img.dataset.gen) {
      const g = gameById(img.dataset.gen);
      if (g) {
        if (g.art.branded && !img.parentElement.classList.contains('game-ico'))
          img.insertAdjacentHTML('afterend', artLogo(g, img.closest('.tile') ? 'tile-logo' : 'tab-logo'));
        img.outerHTML = artBg({ ...g, art: {} });
      }
    } else if (img.dataset.logoText) {
      img.outerHTML = `<span class="${img.className} as-text">${esc(img.dataset.logoText)}</span>`;
    } else if (img.dataset.logo) {
      img.outerHTML = `<h1 class="hero-title">${esc(img.dataset.logo)}</h1>`;
    }
  },
  true,
);

/* ---------------- Apparence ---------------- */

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}
function applyLook() {
  const s = S.settings;
  const r = document.documentElement.style;
  r.setProperty('--panelOpacity', (s.glass || 75) / 100);
  r.setProperty('--accent', s.accent);
  r.setProperty('--accent-rgb', hexToRgb(s.accent));
  r.setProperty('--blur', `${s.blur}px`);
  r.setProperty('--dim', s.dim / 100);
  document.body.classList.toggle('reduce-motion', !!s.reduceMotion);
  document.body.classList.toggle('animated', !!s.animatedHome && !s.reduceMotion);
  document.body.classList.toggle('no-avatar', !s.showAvatar);
  document.body.classList.toggle('bg-deep', s.background === 'deep');
  document.documentElement.lang = s.language;
  updateBackground();
}

let bgFront = 'a';
let bgCurrent = null;
const isVideo = (u) => /\.(mp4|webm)(\?|$)/i.test(u || '');

function updateBackground() {
  const s = S.settings;
  let url = null;
  let gen = null;
  if (s.background === 'custom' && s.customBackground) url = s.customBackground;
  else {
    const g = selected();
    if (g) {
      url = g.art.hero || null;
      if (!url) gen = g;
    }
  }
  const art = s.background === 'game' && url && !isVideo(url) ? selected()?.art : null;
  const frame = art?.frame === 'fit';
  const position = art && !frame ? `${art.x ?? 50}% ${art.y ?? 50}%` : '';
  const hasTitle = !!art?.hasTitle;
  const key = url ? JSON.stringify([url, frame, position, hasTitle]) : (gen ? `gen:${gen.id}` : 'none');
  if (key === bgCurrent) return;
  bgCurrent = key;

  const show = (html, css, image) => {
    const next = bgFront === 'a' ? 'b' : 'a';
    const el = $(`#bg-${next}`);
    const old = $(`#bg-${bgFront}`);
    el.innerHTML = html || '';
    el.classList.toggle('framed', !!image);
    el.classList.toggle('full-art', !!position);
    el.style.backgroundPosition = position;
    el.style.backgroundImage = css || '';
    if (image) {
      image.className = 'game-art';
      image.alt = '';
      image.style.setProperty('--ratio', image.naturalWidth / image.naturalHeight);
      el.appendChild(image);
    }
    requestAnimationFrame(() => {
      document.body.classList.toggle('art-with-title', hasTitle);
      el.classList.add('on');
      old.classList.remove('on');
      old.querySelector('video')?.pause();
    });
    bgFront = next;
  };

  if (!url) {
    if (!gen) return show('', '');
    const h = hue(gen.name);
    return show(
      '',
      `radial-gradient(70% 80% at 70% 30%, hsl(${h} 70% 40%), transparent 70%), radial-gradient(60% 70% at 30% 70%, hsl(${(h + 60) % 360} 70% 30%), #0b0714 75%)`,
    );
  }
  if (isVideo(url)) return show(`<video src="${esc(url)}" autoplay muted loop playsinline></video>`);
  const g = selected();
  const tryLoad = (u, fb) => {
    const im = new Image();
    im.onload = () => bgCurrent === key && show('', `url("${u}")`, frame ? im : null);
    im.onerror = () => {
      if (bgCurrent !== key) return;
      if (s.background === 'custom') {
        show('', '');
        return;
      }
      if (fb) tryLoad(fb, null);
      else if (g) {
        bgCurrent = null;
        g.art.hero = null;
        updateBackground();
      }
    };
    im.src = u;
  };
  tryLoad(url, null);
}

/* ---------------- Navigation ---------------- */

const NAV = [
  ['home', 'home', 'nav.home'],
  ['library', 'grid', 'nav.library'],
  ['captures', 'camera', 'nav.captures'],
  ['settings', 'settings', 'nav.settings'],
];

function renderChrome() {
  $('#nav').innerHTML = NAV.map(
    ([id, ic, label]) =>
      `<button class="nav-btn ${S.page === id ? 'active' : ''}" data-go="${id}" data-tip="${esc(t(label))}">${icon(ic, 17)}</button>`,
  ).join('');
  $('#search-btn').innerHTML = icon('search', 16);
  $('#search-btn').dataset.tip = t('top.search');
  const unread = S.notifications.filter((n) => !n.read).length;
  $('#notif-btn').innerHTML =
    `${icon('bell', 16)}${unread ? `<span>${unread}</span>` : ''}${S.running.length ? '<span class="dot"></span>' : ''}`;
  $('#notif-btn').dataset.tip = t('top.notifications');
  const p = S.profile;
  $('#avatar-btn').innerHTML =
    `${p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc((p.name || '?')[0].toUpperCase())}<span class="status"></span>`;
  $('#win-min').innerHTML = icon('minus', 14);
  $('#win-close').innerHTML = icon('x', 14);
  setMaxIcon(false);
}
function setMaxIcon(max) {
  $('#win-max').innerHTML = icon(max ? 'copy' : 'square', 12);
}

function go(page) {
  listeningKey = null;
  if (page !== S.page) S.prevPage = S.page;
  S.page = page;
  closeLayer();
  document.body.className = document.body.className.replace(/\bpage-\w+/g, '').trim();
  document.body.classList.add(`page-${page}`);
  $$('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${page}`));
  renderChrome();
  renderPage();
}

function renderPage() {
  ({ home: renderHome, library: renderLibrary, captures: renderCaptures, settings: renderSettings })[S.page]();
}

/* ---------------- Accueil ---------------- */

function heroHTML(g) {
  const running = S.running.includes(g.id);
  const size = fmtSize(g.sizeBytes);
  const logo = g.art.hasTitle && S.settings.background === 'game' && g.art.hero
    ? `<h1 class="art-title-reader">${esc(g.name)}</h1>`
    : g.art.logo
    ? `<img class="hero-logo" src="${esc(g.art.logo)}" data-logo="${esc(g.name)}" alt="${esc(g.name)}">`
    : `<h1 class="hero-title ${g.name.length > 14 ? 'long' : ''}">${esc(g.name)}</h1>`;
  return `
      ${logo}
      <div class="hero-meta">
        <span title="${esc(g.timeSource || 'Myrix')}">${icon('clock', 14)} ${g.playMs ? fmtDur(g.playMs) : t('meta.notPlayed')}</span>
        <i class="sep"></i>
        <span>${icon('calendar', 14)} ${fmtWhen(g.lastPlayed)}</span>
        ${size ? `<i class="sep"></i><span>${icon('drive', 14)} ${size}</span>` : ''}
        <i class="sep"></i><span class="plat">${esc(platName(g.platform))}</span>
      </div>
      <p class="hero-desc">${esc(S.desc[g.id] ?? '')}</p>
      <div class="hero-actions">
        <button class="btn btn-primary ${running ? 'running' : ''}" data-act="play" data-id="${esc(g.id)}">${icon('play', 15)} ${running ? t('home.playing') : t('home.play')}</button>
        <button class="btn btn-glass ${g.favorite ? 'on' : ''}" data-act="fav" data-id="${esc(g.id)}">${icon('star', 15)} ${g.favorite ? t('home.unfav') : t('home.fav')}</button>
        <button class="btn btn-glass btn-circle" data-act="game-menu" data-id="${esc(g.id)}">${icon('more', 18)}</button>
      </div>`;
}

function gameTab(x, selectedId) {
  return `<button draggable="true" class="tab ${x.id === selectedId ? 'selected' : ''}" data-select="${esc(x.id)}" title="${esc(x.name)}">
      ${artBg(x)}
      <span class="tab-shade"></span>
      ${x.art.branded ? '' : artLogo(x, 'tab-logo')}
      ${S.running.includes(x.id) ? `<span class="live">${t('home.live')}</span>` : ''}
      ${x.favorite ? `<span class="fav">${icon('star', 14)}</span>` : ''}
    </button>`;
}

const homeKey = (list) =>
  S.settings.language +
  list
    .map(
      (x) =>
        `${x.id}|${x.art.thumb || ''}|${x.art.logo || ''}|${x.favorite ? 1 : 0}|${S.running.includes(x.id) ? 1 : 0}`,
    )
    .join(',');

function renderHome() {
  const el = $('#page-home');
  const list = visibleGames();
  if (!list.length) {
    S.homeKey = null;
    el.innerHTML = `<div class="empty-home"><div>
      <h2>${t('home.emptyTitle')}</h2>
      <p>${t('home.emptyText')}</p>
      <div class="hero-actions" style="justify-content:center">
        <button class="btn btn-primary" data-act="rescan">${icon('refresh', 16)} ${t('home.rescan')}</button>
        <button class="btn btn-glass" data-act="add-game">${icon('plus', 16)} ${t('home.addGame')}</button>
      </div></div></div>`;
    return;
  }
  const g = selected();
  S.selectedId = g.id;
  const key = homeKey(list);
  // Même liste de jeux : on ne reconstruit pas la rangée, on change seulement le jeu affiché
  if (S.homeKey === key && $('#home-row')) return updateHome(false, true);
  const scroll = $('#home-row')?.scrollLeft || 0;
  S.homeKey = key;
  el.innerHTML = `
    <div class="hero" key="${esc(g.id)}">${heroHTML(g)}</div>
    <div class="row-wrap">
      <div class="row-label">${t('home.myGames')} · ${list.length}</div>
      <div class="row strip" id="home-row">${list.map((x) => gameTab(x, g.id)).join('')}</div>
    </div>
    <button class="row-arrow" data-act="row-next">${icon('chevronRight', 18)}</button>`;
  const row = $('#home-row');
  row.style.scrollBehavior = 'auto';
  row.scrollLeft = scroll;
  row.style.scrollBehavior = '';
  centerSelected(false);
  updateBackground();
  loadDescription(g);
}

// Fait glisser la rangée pour garder le jeu choisi bien visible
function centerSelected(smooth = true) {
  const row = $('#home-row');
  const sel = row?.querySelector('.tab.selected');
  if (!sel) return;
  const left = sel.offsetLeft - row.offsetLeft;
  const view = row.scrollLeft;
  const margin = sel.offsetWidth * 1.5;
  if (left - margin < view || left + sel.offsetWidth + margin > view + row.clientWidth) {
    row.scrollTo({ left: left - row.clientWidth / 2 + sel.offsetWidth / 2, behavior: smooth ? 'smooth' : 'auto' });
  }
}

function updateHome(animate = true, force = false) {
  const g = selected();
  if (!g) return;
  S.selectedId = g.id;
  for (const c of document.querySelectorAll('#home-row .tab'))
    c.classList.toggle('selected', c.dataset.select === g.id);
  const hero = $('#page-home .hero');
  if (hero && (force || hero.getAttribute('key') !== g.id)) {
    hero.setAttribute('key', g.id);
    if (animate) {
      hero.classList.remove('swap');
      void hero.offsetWidth;
      hero.classList.add('swap');
    }
    hero.innerHTML = heroHTML(g);
  }
  centerSelected(animate);
  updateBackground();
  loadDescription(g);
}

let descTimer = null;
function loadDescription(g) {
  if (g.id in S.desc) return;
  clearTimeout(descTimer);
  descTimer = setTimeout(async () => {
    const d = await api['games:description'](g.id, S.settings.language);
    S.desc[g.id] = d || '';
    if (S.page === 'home' && S.selectedId === g.id) {
      const p = $('.hero-desc');
      if (p) p.textContent = S.desc[g.id];
    }
  }, 250);
}

function selectGame(id) {
  S.selectedId = id;
  if (S.page === 'home' && $('#home-row')) updateHome(true);
  else if (S.page === 'home') renderHome();
  else updateBackground();
}

/* ---------------- Bibliothèque ---------------- */

function libraryTabs(){
 const en=S.settings.language==='en';
 return `<div class="seg lib-modes"><button data-mode="games" class="${S.appsMode?'':'on'}">${en?'Games':'Jeux'}</button><button data-mode="apps" class="${S.appsMode?'on':''}">Applications</button></div>`;
}
async function loadWindowsApps(refresh=false){
 if(S.loadingApps)return;
 S.loadingApps=true;
 S.appError=false;
 try{S.windowsApps=await api['apps:list'](refresh);}
 catch{S.appError=true;}
 finally{S.loadingApps=false;}
 if(S.page==='library'&&S.appsMode)renderLibrary();
}
function renderWindowsApps(el){
 const en=S.settings.language==='en';
 const list=S.windowsApps||[];
 if(!S.windowsApps&&!S.appError&&!S.loadingApps)loadWindowsApps();
 el.innerHTML=`<div class="panel-page"><div class="panel">
 <div class="panel-head"><h1>${t('lib.title')}</h1><span class="sub">Windows · ${list.length}</span>
 <div class="right"><button class="btn btn-glass btn-sm" data-mode="refresh" ${S.loadingApps?'disabled':''}>${icon('refresh',14)} ${en?'Refresh':'Actualiser'}</button></div></div>
 <div class="lib-tools">${libraryTabs()}<div class="search">${icon('search',16)}<input class="text-input" id="app-search" placeholder="${en?'Find an app':'Rechercher une application'}" value="${esc(S.appQuery||'')}"></div></div>
 <div id="app-notice" class="sub" role="status"></div><div class="win-apps"></div></div></div>`;
 const input=el.querySelector('#app-search');
 const draw=()=>{
   S.appQuery=input.value;
   const rows=list.filter(a=>a.name.toLowerCase().includes(input.value.toLowerCase().trim()));
   el.querySelector('#app-notice').textContent=S.loadingApps?(en?'Loading…':'Lecture du menu Démarrer…'):S.appError?(en?'Start menu unavailable':'Menu Démarrer indisponible. Clique sur Actualiser.'):rows.length?'':(en?'No results':'Aucune application trouvée');
   el.querySelector('.win-apps').innerHTML=rows.map(a=>`<button data-win-app="${esc(a.id)}" title="${esc(a.name)}">${a.icon?`<img src="${esc(a.icon)}" alt="">`:icon('grid',28)}<span>${esc(a.name)}</span>${icon('play',14)}</button>`).join('');
 };
 input.oninput=draw;draw();
}

function renderLibrary() {
  const el = $('#page-library');
  if(S.appsMode)return renderWindowsApps(el);
  const all = visibleGames();
  const plats = [...new Set(all.map((g) => g.platform))];
  const q = S.libSearch.toLowerCase();
  const groups = [...new Set(all.map((g) => g.collection).filter(Boolean))];
  const list = all
    .filter((g) => !S.group || (S.group === '*' ? g.favorite : g.collection === S.group))
    .filter(
      (g) => (S.libFilter === 'all' || g.platform === S.libFilter) && (!q || g.name.toLowerCase().includes(q)),
    );
  const hiddenCount = S.games.filter((g) => g.hidden).length;

  el.innerHTML = `<div class="panel-page"><div class="panel">
    <div class="panel-head">
      <h1>${t('lib.title')}</h1><span class="sub">${t('lib.sub', { n: all.length })}</span>
      <div class="right">
        ${S.games.some(g=>g.platform==='epic')?'<button class="btn btn-glass btn-sm" data-act="epic-sync">Synchroniser Epic</button>':''}
        <button class="btn btn-glass btn-sm" data-act="rescan">${icon('refresh', 14)} ${t('lib.rescan')}</button>
        <button class="btn btn-primary btn-sm" data-act="add-game">${icon('plus', 14)} ${t('lib.add')}</button>
      </div>
    </div>
    <div class="lib-tools">
      ${libraryTabs()}<div class="seg">
        <button class="${S.libFilter === 'all' ? 'on' : ''}" data-lib-filter="all">${t('lib.all')}</button>
        ${plats.map((p) => `<button class="${S.libFilter === p ? 'on' : ''}" data-lib-filter="${p}">${esc(platName(p))}</button>`).join('')}
      </div>
      <div class="search">${icon('search', 16)}<input class="text-input" id="lib-search" placeholder="${esc(t('lib.search'))}" value="${esc(S.libSearch)}"></div>
      <div class="seg" style="margin-left:auto">
        ${['recent', 'time', 'az', 'size'].map((k) => `<button class="${S.settings.sort === k ? 'on' : ''}" data-set-sort="${k}">${t('sort.' + k)}</button>`).join('')}
      </div>
    </div>
    <div class="subtools"><select id="group"><option value="">Toutes les collections</option><option value="*">★ Favoris</option>${groups.map((n) => '<option>' + esc(n) + '</option>').join('')}</select><select id="density"><option value="normal">Grille</option><option value="small">Compacte</option><option value="list">Liste</option></select></div>
    ${
      list.length
        ? `<div class="lib-grid ${esc(S.settings.gridMode)}">${list
            .map(
              (g) => `<div class="lib-item">
          <button class="tile" data-lib-open="${esc(g.id)}" title="${esc(g.name)}">${artBg(g)}<span class="tab-shade"></span>${g.art.branded ? '' : artLogo(g, 'tile-logo')}
            ${S.running.includes(g.id) ? `<span class="live">${t('home.live')}</span>` : ''}
            <span class="hover-play"><span>${icon('play', 20)}</span></span></button>
          <div class="meta"><div class="n">${esc(g.name)}</div>
            <div class="p"><span>${esc(platName(g.platform))}</span>·<span>${g.playMs ? fmtDur(g.playMs) : t('meta.notPlayed')}</span></div></div>
        </div>`,
            )
            .join('')}</div>`
        : `<div class="empty-note">${t('lib.empty')}</div>`
    }
    ${hiddenCount ? `<div class="empty-note"><button class="link-btn boxed" data-act="show-hidden">${t('lib.showHidden', { n: hiddenCount })}</button></div>` : ''}
  </div></div>`;

  $('#group').value = S.group || '';
  $('#group').onchange = (e) => {
    S.group = e.target.value;
    renderLibrary();
  };
  $('#density').value = S.settings.gridMode;
  $('#density').onchange = (e) => setSetting({ gridMode: e.target.value });
  const input = $('#lib-search');
  input.addEventListener('input', () => {
    S.libSearch = input.value;
    const pos = input.selectionStart;
    renderLibrary();
    const i2 = $('#lib-search');
    i2.focus();
    i2.setSelectionRange(pos, pos);
  });
}

/* ---------------- Captures (galerie) ---------------- */

async function loadCaptures() {
  S.captures = await api['captures:list']();
  if (S.page === 'captures') renderCaptures();
  if (S.page === 'settings' && S.settingsTab === 'captures') renderSettings();
}

function renderCaptures() {
  const el = $('#page-captures');
  if (!S.captures) {
    el.innerHTML = `<div class="panel-page"><div class="panel"><div class="empty-note">${icon('refresh', 22, 'spin')}</div></div></div>`;
    loadCaptures();
    return;
  }
  const items = S.captures.items
    .filter(
      (c) =>
        (!S.favClips || S.settings.clipStars?.includes(c.path)) &&
        (!S.capGame || c.name.toLowerCase().includes(S.capGame.toLowerCase())),
    )
    .filter((i) => S.capFilter === 'all' || i.type === S.capFilter);
  const rec = !!S.rec;
  el.innerHTML = `<div class="panel-page"><div class="panel">
    <div class="panel-head">
      <h1>${t('cap.title')}</h1><span class="sub">${t('cap.sub', { n: S.captures.items.length })}</span>
      <div class="right">
        <button class="btn btn-glass btn-sm" data-act="cap-folder">${icon('folder', 14)} ${t('cap.openFolder')}</button>
      </div>
    </div>
    <div class="lib-tools">
      <div class="seg">
        ${['all', 'video', 'image'].map((k) => `<button class="${S.capFilter === k ? 'on' : ''}" data-cap-filter="${k}">${t('cap.f.' + k)}</button>`).join('')}
      </div>
      <div style="margin-left:auto;display:flex;gap:10px">
        <button class="btn btn-glass btn-sm" data-act="screenshot">${icon('image', 14)} ${t('cap.screenshot')} <span class="badge grey">${esc(S.settings.screenshotKey)}</span></button>
        <button class="btn btn-primary btn-sm" data-act="record">${icon('record', 14)} ${rec ? t('cap.stop') : t('cap.record')} <span class="badge grey">${esc(S.settings.recordKey)}</span></button>
      </div>
    </div>
    <div class="subtools"><button class="btn btn-glass btn-sm" data-hub="record">${icon('video')} Replay et qualité</button><button class="btn btn-glass btn-sm" id="favclips">${S.favClips ? 'Toutes les captures' : '★ Favoris'}</button><select id="clipGame"><option value="">Tous les jeux</option>${S.games.map((g) => '<option>' + esc(g.name) + '</option>').join('')}</select><small>${fmtSize(items.reduce((a, c) => a + c.size, 0)) || '0 Mo'}</small></div>
    ${
      items.length
        ? `<div class="cap-grid">${items
            .map(
              (c, i) => `<button class="cap" data-cap="${i}">
          <div class="thumb">${
            c.type === 'video'
              ? `<video src="${esc(c.url)}#t=1" preload="metadata" muted></video>`
              : `<img src="${esc(c.url)}" loading="lazy" alt="">`
          }<span class="type">${icon(c.type === 'video' ? 'video' : 'image', 12)} ${t(c.type === 'video' ? 'cap.clip' : 'cap.shot')}</span></div>
          <div class="info"><div class="n">${esc(c.name)}</div><div class="d">${esc(c.folder)} · ${fmtWhen(c.time)} ${fmtTime(c.time)}</div></div>
        </button>`,
            )
            .join('')}</div>`
        : `<div class="empty-note">${t('cap.empty', { s: esc(S.settings.screenshotKey), r: esc(S.settings.recordKey) })}</div>`
    }
  </div></div>`;
  S.capView = items;
  $('#clipGame').value = S.capGame || '';
  $('#clipGame').onchange = (e) => {
    S.capGame = e.target.value;
    renderCaptures();
  };
  $('#favclips').onclick = () => {
    S.favClips = !S.favClips;
    renderCaptures();
  };
}

function openCapture(c) {
  const media =
    c.type === 'video'
      ? `<video class="media" src="${esc(c.url)}" controls autoplay></video>`
      : `<img class="media" src="${esc(c.url)}" alt="">`;
  showLayer(`<div class="overlay lightbox" data-close>
    ${media}
    <div class="bar">
      <span class="n">${esc(c.name)}</span>
      <button class="btn btn-glass btn-sm" data-cap-act="star">${S.settings.clipStars?.includes(c.path) ? '★' : '☆'}</button>${c.type === 'video' ? '<button class="btn btn-primary btn-sm" data-hub="trim">Découper / MP4</button>' : ''}<button class="btn btn-glass btn-sm" data-cap-act="open">${icon('external', 14)} ${t('cap.open')}</button>
      <button class="btn btn-glass btn-sm" data-cap-act="reveal">${icon('folder', 14)} ${t('cap.reveal')}</button>
      <button class="btn btn-glass btn-sm" data-cap-act="trash">${icon('trash', 14)} ${t('cap.trash')}</button>
      <button class="btn btn-glass btn-sm btn-circle" data-close>${icon('x', 16)}</button>
    </div></div>`);
  S.capOpen = c;
}

/* ---------------- Paramètres ---------------- */

const TABS = [
  ['activity', 'activity', 'tab.activity'],
  ['performance', 'zap', 'tab.performance'],
  ['captures', 'record', 'tab.captures'],
  ['appearance', 'palette', 'tab.appearance'],
  ['system', 'settings', 'tab.system'],
];

function settingRow(label, desc, ctrl) {
  return `<div class="setting"><div class="txt"><div class="label">${label}</div>${desc ? `<div class="desc">${desc}</div>` : ''}</div><div class="ctrl">${ctrl}</div></div>`;
}
const toggle = (key) => `<button class="toggle ${S.settings[key] ? 'on' : ''}" data-toggle="${key}"></button>`;
const seg = (key, opts) =>
  `<div class="seg">${opts.map(([v, l]) => `<button class="${String(S.settings[key]) === String(v) ? 'on' : ''}" data-seg="${key}" data-val="${esc(v)}">${l}</button>`).join('')}</div>`;
const slider = (key, min, max, unit) => {
  const v = S.settings[key];
  return `<div class="slider"><input type="range" min="${min}" max="${max}" value="${v}" data-slider="${key}" data-unit="${unit}" style="--p:${((v - min) / (max - min)) * 100}%"><span class="val">${v}${unit}</span></div>`;
};

function renderSettings() {
  const el = $('#page-settings');
  const tab = S.settingsTab;
  const [, , titleKey] = TABS.find((x) => x[0] === tab);
  const body = {
    activity: activityHtml,
    performance: performanceHtml,
    captures: captureSettingsHtml,
    appearance: appearanceHtml,
    system: systemHtml,
  }[tab]();
  el.innerHTML = `<div class="panel-page">
    <aside class="sidebar">
      ${TABS.map(([id, ic, l]) => `<button class="side-item ${tab === id ? 'active' : ''}" data-tab="${id}"><span class="ico">${icon(ic, 18)}</span>${t(l)}</button>`).join('')}
    </aside>
    <div class="panel">
      <div class="panel-head">
        <h1>${t(titleKey)}</h1><span class="sub">${t(titleKey + '.sub')}</span>
        <div class="right"><button class="link-btn boxed" data-act="back">${t('common.back')}</button><button class="link-btn" data-go="home">${t('common.close')}</button></div>
      </div>
      ${tab === 'activity' ? '' : '<input id="findSetting" class="text-input" placeholder="Filtrer les réglages de cette page">'}
      ${body}
    </div></div>`;
  const filter = $('#findSetting');
  if (filter)
    filter.oninput = () => {
      for (const r of $$('.setting', el))
        r.style.display = r.textContent.toLowerCase().includes(filter.value.toLowerCase()) ? '' : 'none';
    };
  if (tab === 'performance') startPerf();
  else stopPerf();
}

/* ----- Activité ----- */

function playedIn(gameId, from, to = Date.now()) {
  let ms = 0;
  for (const s of S.sessions) {
    if (gameId && s.gameId !== gameId) continue;
    const a = Math.max(s.start, from);
    const b = Math.min(s.end, to);
    if (b > a) ms += b - a;
  }
  return ms;
}

function sparkline(values, w = 90, h = 30) {
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / max) * (h - 4) - 2}`).join(' ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${pts}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function activityHtml() {
  const now = Date.now();
  const today = startOfDay();
  const day = 86400000;
  const todayMs = playedIn(null, today);
  const yestMs = playedIn(null, today - day, today);
  const daily = (n) =>
    Array.from({ length: n }, (_, i) => playedIn(null, today - (n - 1 - i) * day, today - (n - 2 - i) * day));
  const d7 = daily(7);
  const d30 = daily(30);
  const w7 = d7.reduce((a, b) => a + b, 0);
  const m30 = d30.reduce((a, b) => a + b, 0);
  const sessions7 = S.sessions.filter((s) => s.end > now - 7 * day).length;
  const daysPlayed = d30.filter((x) => x > 60000).length;
  const total = S.games.reduce((a, g) => a + g.playMs, 0);
  const byPlat = {};
  for (const g of S.games) if (g.playMs) byPlat[g.platform] = (byPlat[g.platform] || 0) + g.playMs;
  const platTxt = Object.entries(byPlat)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([p, ms]) => `${platName(p)} ${fmtDur(ms, true)}`)
    .join(' · ');
  const delta = yestMs ? Math.round(((todayMs - yestMs) / yestMs) * 100) : null;
  const max7 = Math.max(...d7, 1);

  const cards = `<div class="stat-cards">
    <div class="card stat-card"><div class="top"><span>${t('act.today')}</span><span>${new Date().toLocaleDateString(S.settings.language, { weekday: 'long' })}</span></div>
      <div class="big">${fmtDur(todayMs)}</div>
      <div class="foot">${delta === null ? `<span class="badge grey">—</span>` : `<span class="badge ${delta >= 0 ? 'green' : 'red'}">${delta >= 0 ? '+' : ''}${delta}%</span>`} ${t('act.vsYesterday')}</div>
      <div class="viz mini-bars">${d7.map((v, i) => `<i class="${i === 6 ? '' : 'dim'}" style="height:${Math.max(4, (v / max7) * 34)}px"></i>`).join('')}</div></div>
    <div class="card stat-card"><div class="top"><span>${t('act.7days')}</span><span>${t('act.sessions', { n: sessions7 })}</span></div>
      <div class="big">${fmtDur(w7)}</div>
      <div class="foot"><span class="badge green">${t('act.avg')}</span> ${fmtDur(w7 / 7)} ${t('act.perDay')}</div>
      <div class="viz">${sparkline(d7)}</div></div>
    <div class="card stat-card"><div class="top"><span>${t('act.30days')}</span><span>${daysPlayed}/30 ${t('act.days')}</span></div>
      <div class="big">${fmtDur(m30)}</div>
      <div class="foot">${t('act.max')} <b>${fmtDur(Math.max(...d30))}</b> / ${t('act.day')}</div>
      <div class="viz"><div class="ring" style="--v:${Math.round((daysPlayed / 30) * 100)}" data-label="${Math.round((daysPlayed / 30) * 100)}%"></div></div></div>
    <div class="card stat-card"><div class="top"><span>${t('act.total')}</span><span>${t('act.games', { n: S.games.length })}</span></div>
      <div class="big">${fmtDur(total)}</div>
      <div class="foot">${esc(platTxt || t('act.noData'))}</div></div>
  </div>`;

  const from = { day: today, week: today - 6 * day, month: today - 29 * day, total: 0 }[S.actRange];
  const per = S.games
    .map((g) => ({ g, ms: S.actRange === 'total' ? g.playMs : playedIn(g.id, from) }))
    .filter((x) => x.ms > 0)
    .sort((a, b) => b.ms - a.ms);
  const rangeTotal = per.reduce((a, x) => a + x.ms, 0);
  const top = per.slice(0, 7);
  const maxMs = top[0]?.ms || 1;

  const chart = top.length
    ? `<div class="top-game">${gameIcon(top[0].g)}<span class="name">${esc(top[0].g.name)}</span><span class="badge grey">${t('act.favorite')}</span>
        <div class="track"><i style="width:${(top[0].ms / rangeTotal) * 100}%"></i></div>
        <span class="val">${fmtDur(top[0].ms)} · ${Math.round((top[0].ms / rangeTotal) * 100)}%</span></div>
      <div class="pill-chart">${top
        .map(
          (x) => `<div class="pill-col"><span class="v">${fmtDur(x.ms)}</span>
          <div class="tube"><div class="fill" style="height:${Math.max(1, (x.ms / maxMs) * 100)}%"></div></div>
          ${gameIcon(x.g)}<span class="n">${esc(x.g.name)}</span></div>`,
        )
        .join('')}</div>
      <div class="total-bar">${icon('clock', 16)} ${t('act.rangeTotal')} <div class="track"></div> ${fmtDur(rangeTotal)}</div>`
    : `<div class="empty-note">${t('act.empty')}</div>`;

  const recent = [...S.sessions]
    .filter((s) => s.end - s.start > 30000)
    .sort((a, b) => b.end - a.end)
    .slice(0, 8);

  const year = new Date().getFullYear(),
    allYear = S.sessions.filter((x) => x.start >= new Date(year, 0, 1).getTime()),
    longest = allYear.reduce((m, x) => Math.max(m, x.end - x.start), 0);
  return `${cards}
  <div class="card yearly"><h3>Activité sur 30 jours</h3><div class="days">${d30.map((ms, i) => `<i title="${new Date(today - (29 - i) * day).toLocaleDateString()} • ${fmtDur(ms)}" style="opacity:${0.1 + (0.9 * ms) / Math.max(...d30, 1)}"></i>`).join('')}</div>
  ${year} · ${allYear.length} sessions · Moyenne ${fmtDur(allYear.reduce((a, s) => a + s.end - s.start, 0) / (allYear.length || 1))} · Record ${fmtDur(longest)} · 30 jours précédents ${fmtDur(playedIn(null, today - 59 * day, today - 29 * day))}</div>
    <div class="card chart-card">
      <div class="chart-head"><div><h3>${t('act.perGame')}</h3><div class="sub">${t('act.rangeSub', { t: fmtDur(rangeTotal) })}</div></div>
        <div class="seg">${['day', 'week', 'month', 'total'].map((k) => `<button class="${S.actRange === k ? 'on' : ''}" data-range="${k}">${t('range.' + k)}</button>`).join('')}</div></div>
      ${chart}
    </div>
    <div class="group-title" style="margin-top:28px">${t('act.recent')}</div>
    <div class="sessions-list">${
      recent.length
        ? recent
            .map((s) => {
              const g = gameById(s.gameId);
              return g
                ? `<div class="s">${gameIcon(g)}<b>${esc(g.name)}</b><span class="badge grey">${fmtDur(s.end - s.start)}</span><span class="when">${s.frames ? s.frames.avg + ' FPS • 1 % low ' + (s.frames.low ?? '—') + ' · ' : ''}${s.metrics ? 'CPU ' + s.metrics.cpu + ' % · RAM max ' + s.metrics.ram + ' % · ' : ''}${fmtWhen(s.start)} · ${fmtTime(s.start)}</span></div>`
                : '';
            })
            .join('')
        : `<div class="empty-note">${t('act.noSessions')}</div>`
    }</div>`;
}

/* ----- Performance ----- */

let perfTimer = null;
function performanceHtml() {
  return `<button class="btn btn-glass btn-sm" data-hub="performance">Capteurs et profils du PC</button><div class="stat-cards" style="grid-template-columns:repeat(2,1fr)">
      <div class="card" style="display:flex;align-items:center;gap:24px;padding:22px">
        <div class="ring big" id="cpu-ring" style="--v:0" data-label="–"></div>
        <div><div class="label" style="font-weight:700">${t('perf.cpu')}</div><div class="desc" id="cpu-name" style="color:var(--muted);font-size:12px;margin-top:6px"></div></div>
      </div>
      <div class="card" style="display:flex;align-items:center;gap:24px;padding:22px">
        <div class="ring big" id="ram-ring" style="--v:0" data-label="–"></div>
        <div><div class="label" style="font-weight:700">${t('perf.ram')}</div><div class="desc" id="ram-txt" style="color:var(--muted);font-size:12px;margin-top:6px"></div></div>
      </div>
    </div>
    <div class="group-title">${t('perf.whilePlaying')}</div>
    ${settingRow(t('perf.reduceMotion'), t('perf.reduceMotion.d'), toggle('reduceMotion'))}
    ${settingRow(t('perf.gpu'), t('perf.gpu.d'), toggle('disableGpu'))}
    <button class="link-btn boxed" data-tab="system">Lancement et détection des jeux</button>`;
}
async function tickPerf() {
  const s = await api['sys:stats']();
  const cpu = $('#cpu-ring');
  if (!cpu) return stopPerf();
  cpu.style.setProperty('--v', s.cpu);
  cpu.dataset.label = `${s.cpu}%`;
  $('#cpu-name').textContent = `${s.cpuName || ''} · ${s.cores} ${t('perf.threads')}`;
  const pct = Math.round((s.ramUsed / s.ramTotal) * 100);
  const ram = $('#ram-ring');
  ram.style.setProperty('--v', pct);
  ram.dataset.label = `${pct}%`;
  $('#ram-txt').textContent =
    `${(s.ramUsed / 1024 ** 3).toFixed(1)} / ${(s.ramTotal / 1024 ** 3).toFixed(1)} ${t('unit.gb')}`;
}
function startPerf() {
  stopPerf();
  tickPerf();
  perfTimer = setInterval(tickPerf, 2000);
}
function stopPerf() {
  clearInterval(perfTimer);
  perfTimer = null;
}

/* ----- Captures (réglages) ----- */

function captureSettingsHtml() {
  const s = S.settings;
  const folders = S.captures?.folders || [...S.captureDefaults, ...s.captureFolders];
  return `<div class="setting" style="border:0;padding-top:0">
      <div class="txt"><span class="badge ${S.rec ? 'red' : 'green'}">${S.rec ? t('cap.recording') : t('cap.ready')}</span>
        <div class="label" style="font-family:var(--display);font-size:17px;margin-top:10px">${t('cap.recTitle')}</div>
        <div class="desc">${t('cap.recDesc', { r: esc(s.recordKey), s: esc(s.screenshotKey) })}</div></div>
    </div>
    <div style="display:flex;gap:10px;align-items:center;margin:6px 0 10px">
      <button class="btn btn-primary btn-sm" data-act="record">${icon('record', 14)} ${S.rec ? t('cap.stop') : t('cap.record')}</button>
      <button class="btn btn-glass btn-sm" data-act="screenshot">${icon('image', 14)} ${t('cap.screenshot')}</button>
      <span style="margin-left:auto;color:var(--muted);font-size:12px;display:flex;gap:6px;align-items:center">${icon('video', 14)} WebM · ${s.fps} ${t('cap.fps')} · ${t('cap.audio')}</span>
    </div>
    <div class="two-col">
      <div>
        <div class="group-title">${t('cap.shortcuts')}</div>
        ${['overlayKey', 'replayKey'].map((k, i) => settingRow(i ? 'Replay' : 'Overlay en jeu', '', `<button class="keycap" data-key="${k}">${icon('keyboard', 14)} ${esc(s[k])}</button>`)).join('')}
        ${settingRow(t('cap.keyShot'), t('cap.keyShot.d'), `<button class="keycap" data-key="screenshotKey">${icon('keyboard', 14)} ${esc(s.screenshotKey)}</button>`)}
        ${settingRow(t('cap.keyRec'), t('cap.keyRec.d'), `<button class="keycap" data-key="recordKey">${icon('keyboard', 14)} ${esc(s.recordKey)}</button>`)}
        ${settingRow(t('cap.sound'), t('cap.sound.d'), toggle('captureSound'))}
      </div>
      <div>
        <div class="group-title">${t('cap.alerts')}</div>
        ${settingRow(t('cap.overlay'), t('cap.overlay.d'), '')}
        <div style="margin:-4px 0 14px">${seg('captureNotify', [
          ['top-left', t('pos.tl')],
          ['top-right', t('pos.tr')],
          ['bottom-right', t('pos.br')],
          ['off', t('pos.off')],
        ])}</div>
        <div class="group-title">${t('cap.folders')}</div>
        <div class="folder-list">${folders
          .map(
            (f) =>
              `<div class="f">${icon('folder', 14)}<span title="${esc(f)}">${esc(f)}</span>${
                s.captureFolders.includes(f)
                  ? `<button class="link-btn" data-rm-folder="${esc(f)}">${icon('x', 14)}</button>`
                  : ''
              }</div>`,
          )
          .join('')}</div>
        <button class="btn btn-glass btn-sm" style="margin-top:12px" data-act="add-folder">${icon('plus', 14)} ${t('cap.addFolder')}</button>
      </div>
    </div>`;
}

/* ----- Apparence ----- */

const ACCENTS = ['#38bdf8', '#a78bfa', '#a855f7', '#f43f5e', '#f97316', '#facc15', '#22c55e', '#14b8a6', '#ffffff'];

function appearanceHtml() {
  const s = S.settings;
  const custom = !ACCENTS.includes(s.accent);
  return `<div class="group-title">${t('app.colors')}</div>
    ${settingRow(
      t('app.accent'),
      t('app.accent.d'),
      `<div class="swatches">${ACCENTS.map((c) => `<button class="swatch ${s.accent === c ? 'on' : ''}" style="background:${c}" data-accent="${c}"></button>`).join('')}
        <label class="swatch swatch-custom ${custom ? 'on' : ''}"><input type="color" id="accent-custom" value="${esc(s.accent)}"></label></div>`,
    )}
    <div class="group-title">${t('app.background')}</div>
    ${settingRow(
      t('app.bgPages'),
      t('app.bgPages.d'),
      `${seg('background', [
        ['game', t('app.bg.game')],
        ['deep', t('app.bg.deep')],
        ['custom', t('app.bg.custom')],
      ])}`,
    )}
    ${
      s.background === 'custom'
        ? settingRow(
            t('app.bgFile'),
            esc(
              decodeURI(s.customBackground || '')
                .split('/')
                .pop() || '—',
            ),
            `<button class="btn btn-glass btn-sm" data-act="pick-bg">${icon('image', 14)} ${t('app.choose')}</button>`,
          )
        : ''
    }
    ${settingRow(t('app.blur'), t('app.blur.d'), slider('blur', 0, 60, 'px'))}
    ${settingRow(t('app.dim'), t('app.dim.d'), slider('dim', 0, 90, '%'))}
    <div class="group-title">${t('app.ui')}</div>
    ${settingRow(t('app.avatar'), t('app.avatar.d'), toggle('showAvatar'))}
    ${settingRow(t('app.animated'), t('app.animated.d'), toggle('animatedHome'))}
    <div class="group-title">${t('app.profile')}</div>
    ${settingRow(t('app.name'), t('app.name.d'), `<input class="text-input" id="profile-name" value="${esc(S.profile.name)}" maxlength="24">`)}
    ${settingRow(
      t('app.photo'),
      t('app.photo.d'),
      `<button class="avatar" data-act="pick-avatar" style="width:44px;height:44px">${S.profile.avatar ? `<img src="${esc(S.profile.avatar)}" alt="">` : esc((S.profile.name || '?')[0])}</button>
       <button class="btn btn-glass btn-sm" data-act="pick-avatar">${t('app.choose')}</button>`,
    )}`;
}

/* ----- Système ----- */

function systemHtml() {
  const s = S.settings;
  const hidden = S.games.filter((g) => g.hidden).length;
  return `<div class="group-title">${t('sys.language')}</div>
    ${settingRow(
      t('sys.language'),
      t('sys.language.d'),
      seg('language', [
        ['fr', 'Français'],
        ['en', 'English'],
      ]),
    )}
    <div class="group-title">Overlay</div>
    ${settingRow('Overlay en jeu', 'Clique puis appuie sur la combinaison souhaitée.', `<button class="keycap" data-key="overlayKey">${icon('keyboard',14)} ${esc(s.overlayKey)}</button>`)}
    <div class="group-title">${t('sys.library')}</div>
    ${settingRow(
      t('sys.sort'),
      t('sys.sort.d'),
      seg(
        'sort',
        ['recent', 'time', 'az', 'size'].map((k) => [k, t('sort.' + k)]),
      ),
    )}
    ${settingRow(t('sys.hideNever'), t('sys.hideNever.d'), toggle('hideNeverPlayed'))}
    ${settingRow(t('sys.silent'), t('sys.silent.d'), toggle('silentLaunch'))}
    ${settingRow(t('sys.minimize'), t('sys.minimize.d'), toggle('minimizeOnLaunch'))}
    ${settingRow(
      t('sys.poll'),
      t('sys.poll.d'),
      seg('pollSeconds', [
        [5, '5 s'],
        [15, '15 s'],
        [30, '30 s'],
      ]),
    )}
    ${settingRow(t('sys.rescan'), t('sys.rescan.d', { n: S.games.length }), `<button class="btn btn-glass btn-sm" data-act="rescan">${icon('refresh', 14)} ${t('lib.rescan')}</button><button class="btn btn-glass btn-sm" data-act="add-game">${icon('plus', 14)} ${t('lib.add')}</button>`)}
    ${hidden ? settingRow(t('sys.hidden'), t('sys.hidden.d', { n: hidden }), `<button class="btn btn-glass btn-sm" data-act="show-hidden">${t('sys.unhide')}</button>`) : ''}
    <div class="group-title">${t('sys.startup')}</div>
    ${settingRow(t('sys.login'), t('sys.login.d'), toggle('openAtLogin'))}
    ${settingRow(t('sys.startMin'), t('sys.startMin.d'), toggle('startMinimized'))}
    ${settingRow(t('sys.tray'), t('sys.tray.d'), toggle('closeToTray'))}
    <div class="group-title">${t('sys.about')}</div>
    ${settingRow(`Myrix ${esc(S.version)}`, t('sys.about.d'), `<button class="btn btn-glass btn-sm" data-act="quit">${icon('power', 14)} ${t('menu.quit')}</button>`)}
    ${settingRow(
      t('upd.title'),
      t('upd.' + (S.update?.state || 'idle'), { v: esc(S.update?.version || ''), p: S.update?.percent ?? 0 }),
      S.update?.state === 'ready'
        ? `<button class="btn btn-primary btn-sm" data-act="update-install">${icon('refresh', 14)} ${t('upd.install')}</button>`
        : `<button class="btn btn-glass btn-sm" data-act="update-check">${icon('refresh', 14)} ${t('upd.check')}</button>`,
    )}`;
}

/* ---------------- Couches flottantes ---------------- */

function showLayer(html) {
  $('#layer').innerHTML = html;
}
function closeLayer() {
  $('#layer').innerHTML = '';
  S.capOpen = null;
}

function toggleNotifications() {
  if ($('.notif-panel')) return closeLayer();
  const list = S.notifications;
  showLayer(`<div class="pop notif-panel">
    <header><b>${t('notif.title')}</b>${list.length ? `<button class="link-btn" data-act="notif-clear">${t('notif.clear')}</button>` : ''}</header>
    <div class="notif-list">${
      list.length
        ? list
            .map(
              (
                n,
              ) => `<div class="notif ${n.read ? '' : 'unread'}"><div class="ni">${icon(notifIcon(n.title), 16)}</div>
              <div><div class="t">${esc(n.title)}</div><div class="b">${esc(n.body)}</div><div class="w">${fmtWhen(n.time)} · ${fmtTime(n.time)}</div></div></div>`,
            )
            .join('')
        : `<div class="empty-note">${t('notif.empty')}</div>`
    }</div></div>`);
  if (list.some((n) => !n.read)) {
    api['notifications:read']();
    list.forEach((n) => (n.read = true));
    renderChrome();
  }
}
function notifIcon(title) {
  if (/capture|clip|enregistr|record|screenshot/i.test(title)) return 'camera';
  if (/session|jeu|game|lanc/i.test(title)) return 'gamepad';
  return 'sparkles';
}

function avatarMenu() {
  if ($('.avatar-menu')) return closeLayer();
  const p = S.profile;
  showLayer(`<div class="pop menu avatar-menu" style="top:70px;right:80px">
    <div class="head"><div class="avatar">${p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc((p.name || '?')[0])}</div>
      <div><b>${esc(p.name)}</b><small>${S.running.length ? t('menu.inGame', { g: esc(gameById(S.running[0])?.name || '') }) : t('menu.online')}</small></div></div>
    <hr>
    <button data-open-tab="activity">${icon('activity', 16)} ${t('tab.activity')}</button>
    <button data-open-tab="appearance">${icon('palette', 16)} ${t('tab.appearance')}</button>
    <button data-open-tab="system">${icon('settings', 16)} ${t('tab.system')}</button>
    <hr>
    <button class="danger" data-act="quit">${icon('power', 16)} ${t('menu.quit')}</button>
  </div>`);
}

function gameMenu(id, anchor) {
  const g = gameById(id);
  if (!g) return;
  const r = anchor.getBoundingClientRect();
  const top = Math.max(12, Math.min(innerHeight - 410, r.top - 340));
  showLayer(`<div class="pop menu" style="left:${Math.min(r.left, innerWidth - 300)}px;top:${top}px;max-height:90vh;overflow:auto">
    <button data-gm="rename">${icon('edit', 16)} ${t('gm.rename')}</button>
    ${g.canOpenFolder ? `<button data-gm="folder">${icon('folder', 16)} ${t('gm.folder')}</button>` : ''}
    <hr>
    <button data-game-hub="profile">${icon('gamepad', 16)} Profil et collection</button><button data-game-hub="art">${icon('image', 16)} Modifier les visuels</button><button data-gm="hero">${icon('video', 16)} ${t('gm.hero')}</button>
    <button data-gm="logo">${icon('sparkles', 16)} ${t('gm.logo')}</button>
    <button data-gm="reset">${icon('refresh', 16)} ${t('gm.reset')}</button>
    <hr>
    <button data-gm="hide">${icon('eyeOff', 16)} ${t('gm.hide')}</button>
    ${g.platform === 'custom' ? `<button class="danger" data-gm="remove">${icon('trash', 16)} ${t('gm.remove')}</button>` : ''}
  </div>`);
  S.menuGame = id;
}

function renameDialog(g) {
  showLayer(`<div class="overlay" data-close><div class="pop dialog">
    <h3>${t('gm.rename')}</h3>
    <input class="text-input" id="rename-input" value="${esc(g.name)}" maxlength="60">
    <div class="actions"><button class="btn btn-glass btn-sm" data-close>${t('common.cancel')}</button><button class="btn btn-primary btn-sm" data-act="rename-ok">${t('common.save')}</button></div>
  </div></div>`);
  const i = $('#rename-input');
  i.focus();
  i.select();
}

let searchIdx = 0;
function openSearch() {
  showLayer(`<div class="overlay" data-close><div class="pop search-box">
    <div class="in">${icon('search', 18)}<input id="search-input" placeholder="${esc(t('search.placeholder'))}" autocomplete="off"><span class="badge grey">Esc</span></div>
    <div class="search-results" id="search-results"></div></div></div>`);
  searchIdx = 0;
  const input = $('#search-input');
  input.focus();
  const draw = () => {
    const q = input.value.toLowerCase().trim();
    const res = visibleGames()
      .filter((g) => !q || g.name.toLowerCase().includes(q))
      .slice(0, 8);
    searchIdx = Math.min(searchIdx, Math.max(0, res.length - 1));
    $('#search-results').innerHTML = res.length
      ? res
          .map(
            (g, i) =>
              `<button class="${i === searchIdx ? 'on' : ''}" data-search-pick="${esc(g.id)}">${gameIcon(g)}<span class="n">${esc(g.name)}</span><span class="p">${esc(platName(g.platform))}</span></button>`,
          )
          .join('')
      : `<div class="empty-note">${t('search.none')}</div>`;
    return res;
  };
  let res = draw();
  input.addEventListener('input', () => {
    searchIdx = 0;
    res = draw();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') searchIdx = Math.min(searchIdx + 1, res.length - 1);
    else if (e.key === 'ArrowUp') searchIdx = Math.max(searchIdx - 1, 0);
    else if (e.key === 'Enter' && res[searchIdx]) return pickSearch(res[searchIdx].id);
    else return;
    e.preventDefault();
    res = draw();
  });
}
function pickSearch(id) {
  closeLayer();
  S.selectedId = id;
  go('home');
}

function toast(title, body) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<div class="notif"><div class="ni">${icon(notifIcon(title), 16)}</div></div><div><div class="t">${esc(title)}</div><div class="b">${esc(body)}</div></div>`;
  $('#toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), 3800);
  setTimeout(() => el.remove(), 4200);
}

/* ---------------- Enregistrement de l'écran ---------------- */

function beep(freq) {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.25);
  } catch {}
}

function refreshCaptureViews() {
  if (S.page === 'captures' || (S.page === 'settings' && S.settingsTab === 'captures')) renderPage();
}

/* ---------------- Actions ---------------- */

async function setSetting(patch) {
  S.settings = await api['settings:set'](patch);
  if ('language' in patch) {
    setLang(S.settings.language);
    S.desc = {};
  }
  applyLook();
  renderChrome();
  renderPage();
}

async function setGames(list) {
  if (list) S.games = list;
  renderPage();
}

async function launch(id) {
  const g = gameById(id);
  if (!g) return;
  if (S.running.includes(id)) return;
  document.body.classList.add('starting-game');
  setTimeout(() => document.body.classList.remove('starting-game'), 1200);
  if (!(await api['games:launch'](id))) return;
  toast(t('home.launching'), g.name);
}

let listeningKey = null;

document.addEventListener('click', async (e) => {
  const el = e.target.closest('button, [data-close], label');
  if (!el) {
    if (!e.target.closest('.pop')) closeLayer();
    return;
  }
  const d = el.dataset;

  if ('close' in d && (e.target === el || el.tagName === 'BUTTON')) return closeLayer();
  if (d.go) return go(d.go);
  if (d.select) return selectGame(d.select);
  if (d.libOpen) {
    S.selectedId = d.libOpen;
    return go('home');
  }
  if(d.mode){
    S.appsMode=d.mode!=='games';
    if(d.mode==='refresh')loadWindowsApps(true);
    return renderLibrary();
  }
  if(d.winApp){
    try{await api['apps:launch'](d.winApp);}catch{toast('Windows','Impossible de démarrer cette application.');}
    return;
  }
  if (d.libFilter) {
    S.libFilter = d.libFilter;
    return renderLibrary();
  }
  if (d.setSort) return setSetting({ sort: d.setSort });
  if (d.capFilter) {
    S.capFilter = d.capFilter;
    return renderCaptures();
  }
  if (d.cap) return openCapture(S.capView[Number(d.cap)]);
  if (d.capAct) {
    const c = S.capOpen;
    if (!c) return;
    if (d.capAct === 'star') {
      const keys = new Set(S.settings.clipStars || []);
      if (keys.has(c.path)) keys.delete(c.path);
      else keys.add(c.path);
      closeLayer();
      return setSetting({ clipStars: [...keys] });
    }
    if (d.capAct === 'open') api['captures:open'](c.path);
    if (d.capAct === 'reveal') api['captures:reveal'](c.path);
    if (d.capAct === 'trash') {
      if (!confirm('Déplacer cette capture dans la corbeille ?')) return;
      await api['captures:trash'](c.path);
      closeLayer();
      loadCaptures();
    }
    return;
  }
  if (d.tab) {
    S.settingsTab = d.tab;
    return renderSettings();
  }
  if (d.openTab) {
    S.settingsTab = d.openTab;
    return go('settings');
  }
  if (d.range) {
    S.actRange = d.range;
    return renderSettings();
  }
  if (d.toggle) return setSetting({ [d.toggle]: !S.settings[d.toggle] });
  if (d.seg) {
    const v = typeof S.settings[d.seg] === 'number' ? Number(d.val) : d.val;
    if (d.seg === 'background' && v === 'custom' && !S.settings.customBackground) {
      const s = await api['settings:pickBackground']();
      if (s) S.settings = s;
      applyLook();
      return renderPage();
    }
    return setSetting({ [d.seg]: v });
  }
  if (d.accent) return setSetting({ accent: d.accent });
  if (d.key) {
    listeningKey = d.key;
    el.classList.add('listening');
    el.innerHTML = `${icon('keyboard', 14)} …`;
    return;
  }
  if (d.rmFolder) {
    S.settings = await api['captures:removeFolder'](d.rmFolder);
    return loadCaptures();
  }
  if (d.searchPick) return pickSearch(d.searchPick);
  if (d.gm) {
    const g = gameById(S.menuGame);
    closeLayer();
    if (!g) return;
    if (d.gm === 'rename') return renameDialog(g);
    if (d.gm === 'folder') return api['games:openFolder'](g.id);
    if (['hero', 'logo'].includes(d.gm)) {
      const list = await api['games:pickImage'](g.id, d.gm);
      if (list) {
        bgCurrent = null;
        setGames(list);
      }
      return;
    }
    if (d.gm === 'reset') {
      bgCurrent = null;
      return setGames(await api['games:resetImages'](g.id));
    }
    if (d.gm === 'hide') {
      S.selectedId = null;
      return setGames(await api['games:override'](g.id, { hidden: true }));
    }
    if (d.gm === 'remove') return setGames(await api['games:removeCustom'](g.id));
    return;
  }

  switch (d.act) {
    case 'play': {
      return launch(d.id);
    }
    case 'fav': {
      const g = gameById(d.id);
      return setGames(await api['games:override'](d.id, { favorite: !g.favorite }));
    }
    case 'game-menu':
      return gameMenu(d.id, el);
    case 'row-next':
      return $('#home-row')?.scrollBy({ left: 600 });
    case 'epic-sync': return epicDialog();
    case 'rescan': {
      el.innerHTML = `${icon('refresh', 14, 'spin')} ${t('lib.scanning')}`;
      const list = await api['games:scan']();
      toast(t('lib.scanDone'), t('sys.rescan.d', { n: list.length }));
      return setGames(list);
    }
    case 'add-game': {
      const list = await api['games:addCustom']();
      return list && setGames(list);
    }
    case 'show-hidden': {
      let list = S.games;
      for (const g of S.games.filter((x) => x.hidden)) list = await api['games:override'](g.id, { hidden: false });
      return setGames(list);
    }
    case 'back':
      return go(S.prevPage === 'settings' ? 'home' : S.prevPage);
    case 'notif-clear':
      await api['notifications:clear']();
      S.notifications = [];
      renderChrome();
      return closeLayer();
    case 'quit':
      return api['win:quit']();
    case 'update-check':
      return api['update:check']();
    case 'update-install':
      return api['update:install']();
    case 'cap-folder':
      return api['captures:openFolder']();
    case 'screenshot':
      if (S.settings.captureSound) beep(1200);
      await api['captures:screenshot']();
      return loadCaptures();
    case 'record':
      return toggleRecording();
    case 'add-folder':
      S.settings = await api['captures:addFolder']();
      return loadCaptures();
    case 'pick-bg': {
      const s = await api['settings:pickBackground']();
      if (s) S.settings = s;
      bgCurrent = null;
      applyLook();
      return renderPage();
    }
    case 'pick-avatar': {
      const p = await api['profile:pickAvatar']();
      if (p) S.profile = p;
      renderChrome();
      return renderPage();
    }
    case 'rename-ok': {
      const v = $('#rename-input').value.trim();
      const id = S.menuGame;
      closeLayer();
      if (v) setGames(await api['games:override'](id, { name: v }));
      return;
    }
  }
});

// Clic sur le fond sombre d'une fenêtre = fermer
document.addEventListener('mousedown', (e) => {
  if (e.target.matches('.overlay')) closeLayer();
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.slider) {
    const min = Number(el.min);
    const max = Number(el.max);
    el.style.setProperty('--p', `${((el.value - min) / (max - min)) * 100}%`);
    el.nextElementSibling.textContent = el.value + el.dataset.unit;
    S.settings[el.dataset.slider] = Number(el.value);
    applyLook();
  }
});
document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset.slider) setSetting({ [el.dataset.slider]: Number(el.value) });
  if (el.id === 'accent-custom') setSetting({ accent: el.value });
  if (el.id === 'profile-name') {
    S.profile = await api['profile:set']({ name: el.value.trim() || 'Joueur' });
    renderChrome();
  }
});

// Raccourcis clavier : flèches + Entrée à l'accueil, Ctrl+K pour chercher
document.addEventListener('keydown', (e) => {
  if (listeningKey) {
    e.preventDefault();
    if(e.repeat)return;
    if (e.key === 'Escape') {
      listeningKey = null;
      return renderSettings();
    }
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    const parts = [];
    if (e.metaKey) parts.push('Super');
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    parts.push(({ ' ': 'Space', '+':'Plus',ArrowUp:'Up',ArrowDown:'Down',ArrowRight:'Right',ArrowLeft:'Left' })[k]||k);
    const key = listeningKey;
    listeningKey = null;
    if (
      ['overlayKey', 'replayKey', 'screenshotKey', 'recordKey'].some(
        (k) => k !== key && S.settings[k] === parts.join('+'),
      )
    ) {
      toast('Raccourci déjà utilisé', 'Choisis une autre combinaison.');
      return renderSettings();
    }
    return setSetting({ [key]: parts.join('+') }).catch(()=>{
      renderSettings();
      toast('Raccourci indisponible','Ancien raccourci conservé.');
    });
  }
  if (e.key === 'Escape') return closeLayer();
  if (
    (e.ctrlKey && e.key.toLowerCase() === 'k') ||
    (e.key === '/' && !/INPUT/.test(document.activeElement.tagName))
  ) {
    e.preventDefault();
    return openSearch();
  }
  if (S.page !== 'home' || $('#layer').innerHTML || /INPUT|SELECT/.test(document.activeElement.tagName)) return;
  const list = visibleGames();
  const i = list.findIndex((g) => g.id === S.selectedId);
  if (e.key === 'ArrowRight' && i < list.length - 1) selectGame(list[i + 1].id);
  if (e.key === 'ArrowLeft' && i > 0) selectGame(list[i - 1].id);
  if (e.key === 'Enter' && list[i]) launch(list[i].id);
});

// Molette verticale = défilement horizontal de la rangée de jeux
document.addEventListener(
  'wheel',
  (e) => {
    const row = e.target.closest('#home-row');
    if (row && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      row.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  },
  { passive: false },
);

$('#search-btn').addEventListener('click', openSearch);
$('#notif-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  toggleNotifications();
});
$('#avatar-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  avatarMenu();
});
$('#win-min').addEventListener('click', () => api['win:minimize']());
$('#win-max').addEventListener('click', () => api['win:maximize']());
$('#win-close').addEventListener('click', () => api['win:close']());

/* ---------------- Démarrage ---------------- */

async function init() {
  const st = await api['state:get']();
  Object.assign(S, st);
  setLang(S.settings.language);
  applyLook();
  go('home');

  gameChanged();
  api.on('games:updated', (list) => {
    S.games = list;
    bgCurrent = null;
    renderPage();
    updateBackground();
  });
  api.on('state:running', (ids) => {
    S.running = ids;
    gameChanged();
    renderChrome();
    renderPage();
  });
  api.on('notify', (n) => {
    S.notifications.unshift(n);
    renderChrome();
    if (document.hasFocus() && !S.settings.dnd && !S.running.some((id) => gameById(id)?.pc?.quiet))
      toast(n.title, n.body);
  });
  api.on('audio:pcm',chunk=>captureBus?.pcm(chunk));
  api.on('audio:lost',()=>{
    if(S.rec?.recorder.state==='recording') S.rec.recorder.stop();
    api['pc:run']('captureError',{message:'Audio interrompu. Vérifie le jeu et Discord dans la barre latérale › Son.'}).catch(()=>{});
    toast('Capture audio interrompue','Vérifie le jeu et Discord dans la barre latérale › Son.');
  });
  api.on('record:toggle', toggleRecording);
  api.on('captures:changed', () => {
    if (S.page === 'captures') loadCaptures();
    else S.captures = null;
  });
  api.on('win:maximized', setMaxIcon);
  S.update = await api['update:get']();
  api.on('update:state', (u) => {
    S.update = u;
    if (S.page === 'settings' && S.settingsTab === 'system') renderSettings();
  });
}

init();

/* ---------------- Jaquettes : relief au survol ---------------- */

// La jaquette s'incline légèrement vers la souris, avec un reflet de lumière
document.addEventListener('pointermove', (e) => {
  const c = e.target.closest?.('.tilt');
  if (!c || document.body.classList.contains('reduce-motion')) return;
  const r = c.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width;
  const y = (e.clientY - r.top) / r.height;
  c.style.setProperty('--rx', `${(0.5 - y) * 10}deg`);
  c.style.setProperty('--ry', `${(x - 0.5) * 12}deg`);
  c.style.setProperty('--mx', `${x * 100}%`);
  c.style.setProperty('--my', `${y * 100}%`);
});
document.addEventListener(
  'pointerleave',
  (e) => {
    const c = e.target;
    if (c.classList?.contains('tilt')) for (const p of ['--rx', '--ry', '--mx', '--my']) c.style.removeProperty(p);
  },
  true,
);
