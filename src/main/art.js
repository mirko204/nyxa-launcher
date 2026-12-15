// Images officielles des jeux : boutique Steam, catalogue Epic (lu sur le PC),
// jaquettes des éditeurs (Twitch) et logos Wikipédia. Aucune image refaite ou générée.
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

// Jeux retirés de la recherche Steam mais dont la page (et les images officielles) existent toujours
const KNOWN_STEAM = { 'rocket league': 252950 };

async function findSteamApp(name, cache) {
  const key = simplify(name);
  if (KNOWN_STEAM[key]) return { id: KNOWN_STEAM[key], exact: true };
  const ck = `steamapp:${key}`;
  if (ck in cache) return cache[ck];
  try {
    const r = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(baseName(name))}&l=english&cc=US`);
    const items = r.items || [];
    const exact = items.find((i) => simplify(i.name) === key);
    const near = items.find((i) => baseName(i.name) === baseName(name));
    // exact = false : autre édition du même jeu (ex. Legacy / Enhanced)
    cache[ck] = exact ? { id: exact.id, exact: true } : near ? { id: near.id, exact: false } : null;
  } catch {
    return null; // pas de cache en cas d'erreur réseau : on réessaiera plus tard
  }
  return cache[ck];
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

const STEAM_CDN = 'https://shared.akamai.steamstatic.com/store_item_assets/';

// Images officielles Steam d'un jeu. Les jeux récents rangent leurs images dans des
// dossiers à code : la boutique (IStoreBrowseService, sans clé) donne les vrais chemins.
// Renvoie, pour chaque emplacement, une liste de liens du meilleur au moins bon.
async function steamArtBatch(appids, cache) {
  const out = {};
  const todo = appids.filter((id) => !cache[`assets:${id}`]);
  for (let i = 0; i < todo.length; i += 40) {
    const ids = todo.slice(i, i + 40);
    try {
      const input = { ids: ids.map((appid) => ({ appid: Number(appid) })), context: { language: 'french', country_code: 'FR' }, data_request: { include_assets: true } };
      const r = await getJson(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1?input_json=${encodeURIComponent(JSON.stringify(input))}`);
      for (const it of r?.response?.store_items || []) {
        const a = it.assets;
        if (!a?.asset_url_format) continue;
        const f = (name) => (name ? STEAM_CDN + a.asset_url_format.replace('${FILENAME}', name) : null);
        cache[`assets:${it.id}`] = {
          cover: [f(a.library_capsule_2x), f(a.library_capsule)].filter(Boolean),
          hero: [f(a.library_hero_2x), f(a.library_hero)].filter(Boolean),
          wide: [f(a.raw_page_background), f(a.page_background)].filter(Boolean),
          t: Date.now(),
        };
      }
    } catch {}
  }
  for (const id of appids) {
    const base = `${STEAM_CDN}steam/apps/${id}`;
    const old = `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}`;
    const a = cache[`assets:${id}`] || { cover: [], hero: [], wide: [] };
    out[id] = {
      cover: [...a.cover, `${base}/library_600x900_2x.jpg`, `${old}/library_600x900_2x.jpg`, `${old}/library_600x900.jpg`],
      hero: [...a.hero, `${base}/library_hero_2x.jpg`, `${old}/library_hero.jpg`],
      logo: [`${base}/logo_2x.png`, `${base}/logo.png`, `${old}/logo.png`],
      wide: [...a.wide, `${old}/page_bg_raw.jpg`],
    };
  }
  return out;
}

// Jaquettes officielles des éditeurs, telles que Twitch les affiche (sans clé)
function twitchCovers(name) {
  const clean = String(name).replace(/[®™©]/g, '').trim();
  const short = clean.replace(/\s+(Legacy|Enhanced|Remastered|Definitive Edition|Deluxe Edition)$/i, '');
  return [...new Set([clean, short, clean.toUpperCase()])].map((n) => `https://static-cdn.jtvnw.net/ttv-boxart/${encodeURIComponent(n)}-900x1200.jpg`);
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

// Visuels officiels choisis à la main pour des jeux sans bonne image automatique.
// heroHasLogo : le visuel contient déjà le logo du jeu (on ne le rajoute pas par-dessus).
const OFFICIAL_ART = {
  valorant: {
    hero: ['https://cmsassets.rgpub.io/sanity/images/dsfx7636/news_live/d8fcad9aadf1d5eec09cbdf47bced1948ba4ec95-3072x1728.png'],
    logo: ['https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fc/Valorant_logo_-_pink_color_version.svg/960px-Valorant_logo_-_pink_color_version.svg.png'],
  },
  'league of legends': {
    hero: ['https://cmsassets.rgpub.io/sanity/images/dsfx7636/news_live/751f022d38016d2b0775e1114e775e86f66ad998-1920x1080.jpg'],
    logo: ['https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d8/League_of_Legends_2019_vector.svg/960px-League_of_Legends_2019_vector.svg.png'],
  },
  'rocket league': {
    // Visuel principal de la page Steam du jeu (1920x1080, avec le logo)
    hero: ['https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/252950/a74d82e5f820e6656e27b907ec252aa3ddb9bbb4/ss_a74d82e5f820e6656e27b907ec252aa3ddb9bbb4.jpg?t=1797267586'],
    heroHasLogo: true,
  },
};
const officialArt = (name) => OFFICIAL_ART[simplify(name)] || {};

module.exports = { officialArt, simplify, baseName, findSteamApp, getDescription, steamArtBatch, twitchCovers, wikiLogo };
