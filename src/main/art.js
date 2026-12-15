// Trouve des images et une description pour les jeux qui ne viennent pas de Steam,
// en cherchant le même jeu dans la boutique Steam.
const { net } = require('electron');

const simplify = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[®™©:'’\-–_.,!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

async function getJson(url) {
  const res = await net.fetch(url, { headers: { 'User-Agent': 'MyrixLauncher/0.2' } });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

// "Grand Theft Auto V Legacy" -> "grand theft auto v" : on retire les mots d'édition
const SUFFIX = / (legacy|enhanced|remastered|definitive|deluxe|ultimate|complete|goty|game of the year|standard|edition)( edition)?$/;
const baseName = (s) => {
  let k = simplify(s);
  for (let i = 0; i < 3; i++) k = k.replace(SUFFIX, '').trim();
  return k;
};

async function findSteamApp(name, cache) {
  const key = simplify(name);
  if (key in cache) return cache[key];
  try {
    const r = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(baseName(name))}&l=french&cc=FR`);
    const items = r.items || [];
    const hit = items.find((i) => simplify(i.name) === key) || items.find((i) => baseName(i.name) === baseName(name));
    cache[key] = hit ? hit.id : null;
  } catch {
    return null; // pas de cache en cas d'erreur réseau : on réessaiera plus tard
  }
  return cache[key];
}

async function getDescription(appid, lang, cache) {
  const k = `${appid}:${lang}`;
  if (cache[k]) return cache[k];
  try {
    const l = lang === 'en' ? 'english' : 'french';
    const r = await getJson(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=${l}&filters=basic`);
    const d = r?.[appid]?.data?.short_description;
    if (d) cache[k] = d.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/<[^>]+>/g, '');
  } catch {}
  return cache[k] || null;
}

function steamArt(appid) {
  const cdn = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}`;
  return {
    coverFallbacks: [`${cdn}/library_600x900.jpg`, `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900_2x.jpg`],
    cover: `${cdn}/library_600x900_2x.jpg`,
    hero: `${cdn}/library_hero.jpg`,
    logo: `${cdn}/logo.png`,
    fallback: `${cdn}/header.jpg`,
  };
}

// Jaquettes Twitch (sans clé) : https://static-cdn.jtvnw.net/ttv-boxart/<Nom>-600x800.jpg
// Un nom inconnu redirige vers une image "404_boxart", qu'on écarte.
async function twitchBoxart(name, cache) {
  const ck = `ttv:${simplify(name)}`;
  if (ck in cache) return cache[ck];
  const clean = String(name).replace(/[®™©]/g, '').trim();
  const short = clean.replace(/\s+(Legacy|Enhanced|Remastered|Definitive Edition|Deluxe Edition)$/i, '');
  for (const n of [...new Set([clean, short, clean.toUpperCase()])]) {
    try {
      const url = `https://static-cdn.jtvnw.net/ttv-boxart/${encodeURIComponent(n)}-600x800.jpg`;
      const res = await net.fetch(url, { method: 'HEAD', redirect: 'follow' });
      if (res.ok && !res.url.includes('404_boxart')) return (cache[ck] = url);
    } catch {
      return null;
    }
  }
  return (cache[ck] = null);
}

// Logo du jeu depuis Wikipédia (seulement si l'image est bien un logo)
async function wikiLogo(name, cache) {
  const ck = `wiki:${simplify(name)}`;
  if (ck in cache) return cache[ck];
  let logo = null;
  try {
    const t = encodeURIComponent(String(name).replace(/[®™©]/g, '').trim().replace(/ /g, '_'));
    const d = await getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${t}`);
    const src = d?.originalimage?.source || '';
    if (/video game/i.test(d?.description || '') && /logo/i.test(src)) logo = src.split('?')[0];
  } catch {
    return null;
  }
  return (cache[ck] = logo);
}

module.exports = { findSteamApp, getDescription, steamArt, twitchBoxart, wikiLogo };

// SteamGridDB (gratuit, clé facultative) : jaquettes, fonds et logos pour tous les jeux,
// y compris ceux qui ne sont pas sur Steam (VALORANT, Fortnite…)
async function steamGridDbArt(name, key, cache) {
  const ck = `sgdb:${simplify(name)}`;
  if (cache[ck]) return cache[ck];
  const get = async (p) => {
    const res = await net.fetch(`https://www.steamgriddb.com/api/v2/${p}`, { headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) throw new Error(String(res.status));
    return (await res.json()).data;
  };
  try {
    const found = await get(`search/autocomplete/${encodeURIComponent(name)}`);
    const game = found?.find((g) => simplify(g.name) === simplify(name)) || found?.[0];
    if (!game) return null;
    const [grids, heroes, logos] = await Promise.all([
      get(`grids/game/${game.id}?dimensions=600x900,342x482,660x930`).catch(() => []),
      get(`heroes/game/${game.id}`).catch(() => []),
      get(`logos/game/${game.id}`).catch(() => []),
    ]);
    const art = { cover: grids[0]?.url, hero: heroes[0]?.url, logo: logos[0]?.url };
    if (!art.cover && !art.hero) return null;
    cache[ck] = art;
    return art;
  } catch {
    return null;
  }
}

module.exports.steamGridDbArt = steamGridDbArt;
