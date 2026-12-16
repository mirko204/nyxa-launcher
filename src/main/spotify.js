const crypto = require('node:crypto'),
  http = require('node:http'),
  path = require('node:path'),
  fs = require('node:fs');
const redirect = 'http://127.0.0.1:8888/callback';
const valid = (id) => typeof id === 'string' && /^[a-zA-Z0-9]{22}$/.test(id);
function item(t) {
  const image = t?.album?.images?.[0]?.url || t?.images?.[0]?.url;
  return {
    id: t?.id,
    title: t?.name || '',
    artist: t?.artists?.map((a) => a.name).join(', ') || t?.owner?.display_name || '',
    image: /^https:\/\/([a-z0-9-]+\.)*(scdn\.co|spotifycdn\.com)\//i.test(image) ? image : '',
    duration: t?.duration_ms || 0,
  };
}
function tracks(list) {
  return list
    .map((row) => row?.item || row?.track || row)
    .filter((t) => t?.type === 'track' && valid(t.id))
    .map(item);
}
function request(action, value, page = 0) {
  const offset = Number.isInteger(page) && page >= 0 && page <= 1000 ? page * 10 : 0;
  const query = 'limit=10&offset=' + offset;
  const read = (url) => ({ url, method: 'GET' });
  const command = (name, body, method = 'PUT') => ({ url: 'me/player/' + name, method, body });
  switch (action) {
    case 'now':
      return read('me/player');
    case 'devices':
      return read('me/player/devices');
    case 'device':
      if (/^[a-zA-Z0-9_-]{1,128}$/.test(value))
        return { url: 'me/player', method: 'PUT', body: { device_ids: [value], play: false } };
      break;
    case 'playlists':
      return read('me/playlists?' + query);
    case 'playlist':
      if (valid(value)) return read('playlists/' + value + '/items?' + query);
      break;
    case 'liked':
      return read('me/tracks?' + query);
    case 'search':
      return read('search?type=track&' + query + '&q=' + encodeURIComponent(String(value).slice(0, 120)));
    case 'track':
      if (valid(value)) return command('play', { uris: ['spotify:track:' + value] });
      break;
    case 'context':
      if (valid(value)) return command('play', { context_uri: 'spotify:playlist:' + value });
      break;
    case 'next':
    case 'previous':
      return command(action, undefined, 'POST');
    case 'pause':
    case 'play':
      return command(action);
    case 'seek':
    case 'volume':
      if (Number.isInteger(value) && value >= 0 && value <= (action === 'seek' ? 86400000 : 100))
        return command((action === 'seek' ? 'seek?position_ms=' : 'volume?volume_percent=') + value);
  }
  throw Error('Commande Spotify invalide.');
}
function create({ app, shell, safeStorage, fetch = global.fetch }) {
  const file = path.join(app.getPath('userData'), 'spotify.bin');
  let credentials,
    login,
    refresh,
    blocked = 0,
    epoch = 0;
  if (fs.existsSync(file))
    try {
      credentials = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
    } catch {}
  const save = (value) => {
    if (!safeStorage.isEncryptionAvailable()) throw Error('Chiffrement Windows indisponible.');
    fs.writeFileSync(file, safeStorage.encryptString(JSON.stringify(value)), { mode: 0o600 });
    credentials = value;
  };
  async function token(id, form, version) {
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      body: new URLSearchParams({ client_id: id, ...form }),
      signal: AbortSignal.timeout(14000),
    });
    if (!res.ok) throw Error('Reconnecte ton compte Spotify et vérifie le Client ID.');
    const body = await res.json();
    if (epoch !== version) throw Error('Session expirée.');
    save({
      id,
      access: body.access_token,
      refresh: body.refresh_token || form.refresh_token,
      until: Date.now() + body.expires_in * 1000,
    });
  }
  function connect(id) {
    if (!/^[a-f0-9]{32}$/i.test(id)) throw Error('Client ID Spotify attendu (32 caractères).');
    if (login) throw Error('Connexion déjà ouverte dans le navigateur.');
    const code = crypto.randomBytes(48).toString('base64url'),
      state = crypto.randomBytes(24).toString('hex');
    const params = new URLSearchParams({
      client_id: id,
      response_type: 'code',
      redirect_uri: redirect,
      state,
      code_challenge_method: 'S256',
      code_challenge: crypto.createHash('sha256').update(code).digest('base64url'),
      scope:
        'user-read-playback-state user-modify-playback-state user-library-read playlist-read-private playlist-read-collaborative',
    });
    const version = ++epoch;
    return new Promise((ok, fail) => {
      let used = false;
      const server = http.createServer((req, res) => {
        let u;
        try {
          u = new URL(req.url, redirect);
        } catch {
          res.writeHead(400);
          res.end();
          return;
        }
        if (
          used ||
          req.method !== 'GET' ||
          req.headers.host !== '127.0.0.1:8888' ||
          u.pathname !== '/callback' ||
          u.searchParams.get('state') !== state
        ) {
          res.writeHead(400);
          res.end();
          return;
        }
        used = true;
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Retourne dans Myrix pour vérifier la connexion.');
        if (!u.searchParams.get('code')) return end(Error('Autorisation annulée.'));
        token(
          id,
          {
            grant_type: 'authorization_code',
            code: u.searchParams.get('code'),
            code_verifier: code,
            redirect_uri: redirect,
          },
          version,
        ).then(() => end(), end);
      });
      const timer = setTimeout(() => end(Error('Connexion expirée.')), 180000);
      const end = (e) => {
        if (login !== end) return;
        login = null;
        clearTimeout(timer);
        server.close();
        if (e) {
          epoch++;
          fail(e);
        } else ok(true);
      };
      login = end;
      server.once('error', () => end(Error('Le port local 8888 est occupé.')));
      server.listen(8888, '127.0.0.1', () =>
        shell.openExternal('https://accounts.spotify.com/authorize?' + params).catch(end),
      );
    });
  }
  async function call({ action, value, page } = {}) {
    if (action === 'info') return { connected: !!credentials, redirect };
    if (action === 'dashboard') return shell.openExternal('https://developer.spotify.com/dashboard');
    if (action === 'open') return shell.openExternal('spotify:');
    if (action === 'connect') return connect(String(value).trim());
    if (action === 'logout') {
      login?.(Error('Connexion annulée'));
      epoch++;
      credentials = null;
      fs.rmSync(file, { force: true });
      return;
    }
    if (!credentials) throw Error('Connecte Spotify.');
    const q = request(action, value, page);
    if (Date.now() < blocked) throw Error('Spotify demande une pause. Réessaie plus tard.');
    if (Date.now() > credentials.until - 60000) {
      refresh ??= token(
        credentials.id,
        { grant_type: 'refresh_token', refresh_token: credentials.refresh },
        epoch,
      ).finally(() => {
        refresh = null;
      });
      await refresh;
    }
    const res = await fetch('https://api.spotify.com/v1/' + q.url, {
      method: q.method,
      signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + credentials.access, 'Content-Type': 'application/json' },
      body: q.body ? JSON.stringify(q.body) : undefined,
    });
    if (res.status === 429) blocked = Date.now() + (Number(res.headers.get('retry-after')) || 30) * 1000;
    if (res.status === 401 && credentials) credentials.until = 0;
    if (!res.ok)
      throw Error(
        {
          401: 'Reconnecte Spotify.',
          403: 'Accès limité par Spotify. Vérifie ton compte et les droits de la playlist.',
          404: 'Lance Spotify sur un appareil, puis réessaie.',
          429: 'Limite Spotify atteinte. Réessaie plus tard.',
        }[res.status] || 'Spotify indisponible.',
      );
    if (res.status === 204 || q.method !== 'GET') return null;
    const body = await res.json();
    if (action === 'devices')
      return body.devices.filter((d) => d.id).map((d) => ({ id: d.id, name: d.name, active: d.is_active }));
    if (action === 'now')
      return {
        song: item(body.item),
        playing: body.is_playing,
        position: body.progress_ms,
        volume: body.device?.volume_percent,
        device: body.device?.name,
      };
    const data = body.tracks || body;
    return {
      list: action === 'playlists' ? data.items.filter((t) => valid(t?.id)).map(item) : tracks(data.items),
      more: !!data.next,
    };
  }
  return {
    call,
    close() {
      login?.(Error('Connexion interrompue'));
    },
  };
}
module.exports = { tracks, request, create };
