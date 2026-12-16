const sp = (action, value, page) => callPC('spotify', { action, value, page });
let collection = 'playlists',
  term = '',
  pageIndex = 0,
  searchTicket = 0,
  playingNow = false;
function spotifyPage() {
  return card('Spotify Premium', '<div id="spotify">Connexion…</div>', true);
}
function spLabel(song) {
  return (
    (song.image ? `<img src="${esc(song.image)}" alt="">` : icon('music', 30)) +
    `<div><b>${esc(song.title)}</b><small>${esc(song.artist)}</small></div>`
  );
}
async function mountSpotify(serial) {
  const info = await sp('info');
  const live = () => ui.serial === serial && hub.open;
  if (!live()) return;
  const root = $('#spotify');
  if (!info.connected) {
    root.innerHTML =
      note('Crée une application Web API Spotify avec cette adresse de retour.') +
      '<code>' +
      esc(info.redirect) +
      '</code>' +
      flex(
        btn('sp:dashboard', 'Spotify Developers', 'external'),
        field('clientId', ''),
        btn('sp:connect', 'Se connecter', 'music', true),
      ) +
      note('Utilise ton Client ID public. Garde le Client Secret pour toi.');
    $('#clientId').placeholder = 'Client ID';
    return;
  }
  root.innerHTML = `<div class="spPlayer"><div class="spSong" id="now"></div>
 <div id="spButtons">${flex(btn('sp:previous', 'Précédent', 'previous'), btn('sp:toggle', 'Lecture', 'play', true), btn('sp:next', 'Suivant', 'next'))}</div></div>
 <div class="spProgress"><span id="elapsed"></span><input id="seekMusic" type="range" min="0" aria-label="Position"><span id="length"></span>${icon('volume', 16)}<input type="range" id="volMusic" aria-label="Volume Spotify"></div>
 <div class="hf"><select id="spDevices" aria-label="Appareil"></select>${btn('sp:devices', 'Actualiser', 'refresh') + btn('sp:open', 'Ouvrir Spotify', 'external') + btn('sp:logout', 'Déconnexion')}</div>
 <hr><div class="hf">${btn('sp:playlists', 'Playlists') + btn('sp:liked', 'Titres likés')}<input type="search" id="queryMusic" placeholder="Rechercher un titre" maxlength="120">${btn('sp:search', 'Rechercher', 'search')}</div>
 <div id="spList"></div>`;
  $('#queryMusic').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      safe(spotifyAction)('search');
    }
  };
  $('#seekMusic').onchange = safe((e) => sp('seek', +e.target.value));
  $('#volMusic').onchange = safe((e) => sp('volume', +e.target.value));
  $('#spDevices').onchange = safe(async (e) => {
    await sp('device', e.target.value);
    await spCurrent();
  });
  safe(spDevices)();
  safe(spCurrent)();
  safe(spList)();
  ui.timer = setInterval(() => {
    if (live() && !document.hidden) spCurrent().catch(() => {});
  }, 5000);
}
async function spDevices() {
  const dest = $('#spDevices'),
    devices = await sp('devices');
  if (!dest?.isConnected) return;
  dest.innerHTML = devices.some((d) => d.active)
    ? ''
    : '<option value="" disabled selected>Choisir un appareil</option>';
  for (const d of devices) dest.add(new Option(d.name, d.id, d.active, d.active));
}
async function spCurrent() {
  const el = $('#now');
  if (!el) return;
  const data = await sp('now');
  if (!el.isConnected) return;
  playingNow = !!data?.playing;
  el.innerHTML = data?.song?.title ? spLabel(data.song) : 'Lance la lecture sur un appareil Spotify.';
  const fmt = (ms) =>
    Math.floor((ms || 0) / 60000) + ':' + String(Math.floor((ms || 0) / 1000) % 60).padStart(2, '0');
  $('#elapsed').textContent = fmt(data?.position);
  $('#length').textContent = fmt(data?.song.duration);
  const button = $('[data-h="sp:toggle"]');
  button.textContent = playingNow ? 'Pause' : 'Lecture';
  if (!$('#seekMusic').matches(':active')) {
    $('#seekMusic').max = data?.song.duration || 1;
    $('#seekMusic').value = data?.position || 0;
  }
  if (!$('#volMusic').matches(':active')) $('#volMusic').value = data?.volume ?? 0;
}
async function spList() {
  const dest = $('#spList'),
    ticket = ++searchTicket;
  dest.textContent = 'Chargement…';
  try {
    const { list, more } = await sp(collection, term, pageIndex);
    if (!dest.isConnected || ticket !== searchTicket) return;
    dest.innerHTML =
      (collection === 'playlist' ? btn('sp:context', 'Lire la playlist', 'play', true) : '') +
      (list
        .map(
          (t) =>
            `<div class="spItem"><div class="spSong">${spLabel(t)}</div>${btn('sp:' + (collection === 'playlists' ? 'playlist' : 'track') + '-' + t.id, collection === 'playlists' ? 'Ouvrir' : 'Lire', collection === 'playlists' ? 'chevronRight' : 'play')}</div>`,
        )
        .join('') || note('Aucun résultat')) +
      flex(pageIndex ? btn('sp:back', 'Page précédente') : '', more ? btn('sp:more', 'Page suivante') : '');
  } catch (e) {
    if (dest.isConnected) dest.textContent = errMsg(e);
  }
}
async function spotifyAction(key) {
  const [action, value] = key.split('-');
  if (action === 'connect' || action === 'logout') {
    const serial = ui.serial;
    await sp(action, $('#clientId')?.value);
    collection = 'playlists';
    term = '';
    pageIndex = 0;
    if (serial === ui.serial) openHub('spotify');
    return;
  }
  if (action === 'devices') return spDevices();
  if (['dashboard', 'open'].includes(action)) return sp(action);
  if (['playlists', 'liked', 'playlist', 'search'].includes(action)) {
    collection = action;
    term = action === 'search' ? $('#queryMusic').value.trim() : value;
    pageIndex = 0;
    return spList();
  }
  if (['more', 'back'].includes(action)) {
    pageIndex = Math.max(0, pageIndex + (action === 'more' ? 1 : -1));
    return spList();
  }
  await sp(
    action === 'toggle' ? (playingNow ? 'pause' : 'play') : action,
    action === 'context' ? term : value,
  );
  setTimeout(() => safe(spCurrent)(), 450);
}
