// Cache local des images de jeux (jaquettes, fonds, logos).
// Les images sont servies par le protocole myrix-img:// : la première fois elles sont
// téléchargées et gardées sur le disque, ensuite elles s'affichent sans réseau.
const { app, net, protocol, nativeImage } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SCHEME = 'myrix-img';
let dir = null;
const pending = new Map();

function registerScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  ]);
}

const keyOf = (url) => crypto.createHash('sha1').update(url).digest('hex');
const cached = (url) => {
  const base = path.join(dir, keyOf(url));
  return fs.existsSync(base) ? base : null;
};

// Télécharge une image et la garde. Renvoie le chemin du fichier, ou null si l'image
// n'existe pas (404, page d'erreur, image "introuvable" de Twitch…).
function download(url) {
  if (pending.has(url)) return pending.get(url);
  const job = (async () => {
    const hit = cached(url);
    if (hit) return hit;
    const miss = path.join(dir, keyOf(url) + '.miss');
    if (fs.existsSync(miss) && Date.now() - fs.statSync(miss).mtimeMs < 3 * 86400e3) return null;
    let res;
    try {
      // Twitch renvoie vers une image "introuvable" quand il ne connaît pas le jeu
      const twitch = url.includes('static-cdn.jtvnw.net');
      res = await net.fetch(url, {signal:AbortSignal.timeout(9500), headers: { 'User-Agent': 'MyrixLauncher/0.3' }, redirect: twitch ? 'manual' : 'follow' });
    } catch {
      return null; // pas de réseau : on réessaiera plus tard
    }
    const type = res.headers.get('content-type') || '';
    const bad = !res.ok || res.status >= 300 || !type.startsWith('image/') || /404_boxart|placeholder/i.test(res.url);
    if (bad) {
      if (res.status === 404 || res.status === 403 || (res.status >= 300 && res.status < 400) || res.ok) fs.writeFileSync(miss, '');
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1024) return fs.writeFileSync(miss, ''), null;
    const file = path.join(dir, keyOf(url));
    fs.writeFileSync(file + '.tmp', buf);
    fs.renameSync(file + '.tmp', file);
    return file;
  })().finally(() => pending.delete(url));
  pending.set(url, job);
  return job;
}

function init() {
  dir = path.join(app.getPath('userData'), 'images');
  fs.mkdirSync(dir, { recursive: true });
  protocol.handle(SCHEME, async (req) => {
    const q = new URL(req.url).searchParams;
    const u = q.get('u');
    const w = Number(q.get('w')) || 0;
    // Fichiers du PC : seulement des images, et seulement en vignette
    const okFile = /^file:\/\//.test(u || '') && w && /\.(jpe?g|png|webp)$/i.test(u);
    if (!u || !(/^https:\/\//.test(u) || okFile)) return new Response(null, { status: 400 });
    const file = u.startsWith('file:') ? decodeURIComponent(new URL(u).pathname).replace(/^\/([A-Za-z]:)/, '$1') : await download(u);
    if (!file || !fs.existsSync(file)) return new Response(null, { status: 404 });
    // Version réduite pour les vignettes (moins de mémoire, défilement fluide)
    if (w) {
      const thumb = path.join(dir, `${keyOf(u)}_w${w}.jpg`);
      if (!fs.existsSync(thumb)) {
        const img = nativeImage.createFromBuffer(await fs.promises.readFile(file));
        if (img.isEmpty()) return new Response(await fs.promises.readFile(file));
        const size = img.getSize();
        const out = size.width > w ? img.resize({ width: w, quality: 'best' }) : img;
        await fs.promises.writeFile(thumb, out.toJPEG(88));
      }
      return new Response(await fs.promises.readFile(thumb), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=31536000' } });
    }
    const buf = await fs.promises.readFile(file);
    return new Response(buf, { headers: { 'Content-Type': mime(buf), 'Cache-Control': 'max-age=31536000' } });
  });
}

function mime(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b.toString('ascii', 0, 4) === 'RIFF') return 'image/webp';
  if (b.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  return 'image/jpeg';
}

// Adresse locale à donner à l'interface
const local = (url) => (url && /^https:\/\//.test(url) ? `${SCHEME}://img/?u=${encodeURIComponent(url)}` : url);
// Vignette d'une image (https ou fichier du PC) à la largeur voulue
const thumbOf = (url, w) => (url ? `${SCHEME}://img/?u=${encodeURIComponent(url.startsWith(SCHEME) ? new URL(url).searchParams.get('u') : url)}&w=${w}` : url);

// Premier lien de la liste qui donne vraiment une image
async function firstWorking(urls) {
  for (const u of urls.filter(Boolean)) if (await download(u)) return u;
  return null;
}

module.exports = { registerScheme, init, local, thumbOf, download, firstWorking };
