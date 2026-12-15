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
  const res = await net.fetch(url, { headers: { 'User-Agent': 'NyxaLauncher' } });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

async function findSteamApp(name, cache) {
  const key = simplify(name);
  if (key in cache) return cache[key];
  try {
    const r = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(name)}&l=french&cc=FR`);
    const hit = (r.items || []).find((i) => simplify(i.name) === key);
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
    cover: `${cdn}/library_600x900_2x.jpg`,
    hero: `${cdn}/library_hero.jpg`,
    logo: `${cdn}/logo.png`,
    fallback: `${cdn}/header.jpg`,
  };
}

module.exports = { findSteamApp, getDescription, steamArt };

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
