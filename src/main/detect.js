// Détection des jeux installés sur Windows : Steam, Epic, Riot, Ubisoft, GOG,
// et quelques éditeurs trouvés dans la liste des programmes installés (Battle.net, EA, Rockstar).
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { parseVdf, getCI } = require('./vdf');

const isWin = process.platform === 'win32';
const PROGRAM_DATA = process.env.ProgramData || 'C:\\ProgramData';

function exists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

function readText(p) {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

function norm(p) {
  return p ? path.normalize(p.replace(/\//g, '\\')).replace(/[\\/]+$/, '') : p;
}

// Lance "reg query" et renvoie un tableau de { key, values: { nom: valeur } }
function regQuery(key, recursive = true) {
  if (!isWin) return Promise.resolve([]);
  return new Promise((resolve) => {
    const args = ['query', key];
    if (recursive) args.push('/s');
    execFile('reg', args, { windowsHide: true, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const out = [];
      let cur = null;
      for (const line of stdout.split(/\r?\n/)) {
        if (/^HKEY_/.test(line)) {
          cur = { key: line.trim(), values: {} };
          out.push(cur);
        } else if (cur) {
          const m = line.match(/^\s{4}(.+?)\s{4}(REG_\w+)\s{4}(.*)$/);
          if (m) cur.values[m[1]] = m[3];
        }
      }
      resolve(out);
    });
  });
}

async function regValue(key, name) {
  const res = await regQuery(key, false);
  return res[0]?.values?.[name];
}

/* ---------------- Steam ---------------- */

const STEAM_SKIP = /steamworks|redistributable|proton|steam linux runtime|\bsdk\b|dedicated server|soundtrack|steamvr|wallpaper engine/i;

async function findSteamPath() {
  const fromReg =
    (await regValue('HKCU\\Software\\Valve\\Steam', 'SteamPath')) ||
    (await regValue('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'));
  const candidates = [fromReg, 'C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam'].filter(Boolean).map(norm);
  return candidates.find((p) => exists(path.join(p, 'steamapps'))) || null;
}

// Temps de jeu et dernière partie enregistrés par Steam pour le compte le plus récent
function readSteamPlaytime(steamPath) {
  const result = {};
  const userdata = path.join(steamPath, 'userdata');
  let users = [];
  try {
    users = fs.readdirSync(userdata).map((u) => {
      const f = path.join(userdata, u, 'config', 'localconfig.vdf');
      let mtime = 0;
      try {
        mtime = fs.statSync(f).mtimeMs;
      } catch {}
      return { f, mtime };
    });
  } catch {
    return result;
  }
  users.sort((a, b) => b.mtime - a.mtime);
  for (const { f } of users.slice(0, 1)) {
    const text = readText(f);
    if (!text) continue;
    const vdf = parseVdf(text);
    const store = getCI(vdf, 'UserLocalConfigStore');
    const apps = getCI(getCI(getCI(getCI(store, 'Software'), 'Valve'), 'Steam'), 'apps');
    if (!apps) continue;
    for (const [id, info] of Object.entries(apps)) {
      result[id] = {
        minutes: Number(getCI(info, 'Playtime') || 0),
        lastPlayed: Number(getCI(info, 'LastPlayed') || 0) * 1000,
      };
    }
  }
  return result;
}

// Cherche une image dans le cache local de Steam (appcache/librarycache)
function steamLocalArt(steamPath, appid) {
  const base = path.join(steamPath, 'appcache', 'librarycache');
  const want = {
    cover: ['library_600x900_2x.jpg', 'library_600x900.jpg'],
    hero: ['library_hero_2x.jpg', 'library_hero.jpg'],
    logo: ['logo_2x.png', 'logo.png'],
  };
  const found = {};
  const dir = path.join(base, String(appid));
  const files = [];
  const walk = (d, depth) => {
    let entries = [];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 2) walk(p, depth + 1);
      else if (e.isFile()) files.push(p);
    }
  };
  walk(dir, 0);
  // Ancien format : fichiers à plat "730_library_600x900.jpg"
  for (const [kind, names] of Object.entries(want)) {
    for (const name of names) {
      const hit = files.find((f) => path.basename(f).toLowerCase() === name);
      const flat = path.join(base, `${appid}_${name}`);
      if (hit) {
        found[kind] = hit;
        break;
      }
      if (exists(flat)) {
        found[kind] = flat;
        break;
      }
    }
  }
  return found;
}

async function detectSteam() {
  const steamPath = await findSteamPath();
  if (!steamPath) return [];
  const libs = new Set([steamPath]);
  const lf = readText(path.join(steamPath, 'steamapps', 'libraryfolders.vdf'));
  if (lf) {
    const vdf = getCI(parseVdf(lf), 'libraryfolders') || {};
    for (const v of Object.values(vdf)) {
      const p = typeof v === 'object' ? getCI(v, 'path') : v;
      if (p && typeof p === 'string') libs.add(norm(p));
    }
  }
  const playtime = readSteamPlaytime(steamPath);
  const games = [];
  for (const lib of libs) {
    const appsDir = path.join(lib, 'steamapps');
    let files = [];
    try {
      files = fs.readdirSync(appsDir).filter((f) => /^appmanifest_\d+\.acf$/i.test(f));
    } catch {
      continue;
    }
    for (const f of files) {
      const text = readText(path.join(appsDir, f));
      if (!text) continue;
      const st = getCI(parseVdf(text), 'AppState');
      if (!st) continue;
      const appid = getCI(st, 'appid');
      const name = getCI(st, 'name') || '';
      if (!appid || appid === '228980' || STEAM_SKIP.test(name)) continue;
      const installdir = getCI(st, 'installdir');
      const pt = playtime[appid] || {};
      const cdn = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}`;
      const local = steamLocalArt(steamPath, appid);
      games.push({
        id: `steam:${appid}`,
        platform: 'steam',
        name,
        steamAppId: Number(appid),
        installDir: installdir ? path.join(appsDir, 'common', installdir) : null,
        sizeBytes: Number(getCI(st, 'SizeOnDisk') || 0),
        importedMinutes: pt.minutes || 0,
        lastPlayed: pt.lastPlayed || 0,
        launch: { type: 'url', url: `steam://rungameid/${appid}` },
        art: {
          cover: local.cover || `${cdn}/library_600x900_2x.jpg`,
          hero: local.hero || `${cdn}/library_hero.jpg`,
          logo: local.logo || `${cdn}/logo.png`,
          fallback: `${cdn}/header.jpg`,
        },
      });
    }
  }
  return games;
}

/* ---------------- Epic Games ---------------- */

// Le launcher Epic garde un cache du catalogue (JSON en base64) avec les images de chaque jeu
function readEpicCatalog() {
  const map = {};
  const text = readText(path.join(PROGRAM_DATA, 'Epic', 'EpicGamesLauncher', 'Data', 'Catalog', 'catcache.bin'));
  if (!text) return map;
  try {
    const items = JSON.parse(Buffer.from(text.trim(), 'base64').toString('utf8'));
    for (const it of items) {
      const imgs = {};
      for (const k of it.keyImages || []) imgs[k.type] = k.url;
      map[`${it.namespace}:${it.id}`] = {
        cover: imgs.DieselGameBoxTall || imgs.OfferImageTall,
        hero: imgs.DieselGameBox || imgs.OfferImageWide || imgs.DieselStoreFrontWide,
        logo: imgs.DieselGameBoxLogo,
        description: it.description,
      };
    }
  } catch {}
  return map;
}

async function detectEpic() {
  const catalog = readEpicCatalog();
  const dir = path.join(PROGRAM_DATA, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.item'));
  } catch {
    return [];
  }
  const games = [];
  for (const f of files) {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (!m.DisplayName || !m.AppName) continue;
      const cats = (m.AppCategories || []).map((c) => String(c).toLowerCase());
      if (cats.length && !cats.includes('games')) continue;
      if (m.bIsIncompleteInstall) continue;
      const id = `${m.CatalogNamespace}%3A${m.CatalogItemId}%3A${m.AppName}`;
      games.push({
        id: `epic:${m.AppName}`,
        platform: 'epic',
        name: m.DisplayName,
        installDir: norm(m.InstallLocation),
        sizeBytes: Number(m.InstallSize || 0),
        importedMinutes: 0,
        lastPlayed: 0,
        launch: { type: 'url', url: `com.epicgames.launcher://apps/${id}?action=launch`, silentParam: '&silent=true' },
        art: Object.fromEntries(
          Object.entries(catalog[`${m.CatalogNamespace}:${m.CatalogItemId}`] || {}).filter(([k, v]) => v && k !== 'description')
        ),
      });
    } catch {}
  }
  return games;
}

/* ---------------- Riot Games ---------------- */

const RIOT_PRODUCTS = {
  valorant: 'VALORANT',
  league_of_legends: 'League of Legends',
  bacon: 'Legends of Runeterra',
  lion: '2XKO',
};

async function detectRiot() {
  const base = path.join(PROGRAM_DATA, 'Riot Games');
  let client = null;
  try {
    const installs = JSON.parse(fs.readFileSync(path.join(base, 'RiotClientInstalls.json'), 'utf8'));
    client = norm(installs.rc_default || installs.rc_live || Object.values(installs.associated_client || {})[0]);
  } catch {}
  if (!client || !exists(client)) client = ['C:\\Riot Games\\Riot Client\\RiotClientServices.exe'].find(exists) || null;
  if (!client) return [];

  const games = [];
  for (const [product, name] of Object.entries(RIOT_PRODUCTS)) {
    const yaml = readText(path.join(base, 'Metadata', `${product}.live`, `${product}.live.product_settings.yaml`));
    if (!yaml) continue;
    const m = yaml.match(/product_install_full_path:\s*"?([^"\r\n]+)"?/);
    const installDir = m ? norm(m[1]) : null;
    if (!installDir || !exists(installDir)) continue;
    games.push({
      id: `riot:${product}`,
      platform: 'riot',
      name,
      installDir,
      sizeBytes: 0,
      importedMinutes: 0,
      lastPlayed: 0,
      launch: { type: 'exe', path: client, args: [`--launch-product=${product}`, '--launch-patchline=live'] },
      art: {},
    });
  }
  return games;
}

/* ---------------- Ubisoft Connect ---------------- */

async function detectUbisoft() {
  const rows = await regQuery('HKLM\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs');
  const games = [];
  for (const r of rows) {
    const id = r.key.split('\\').pop();
    const dir = r.values.InstallDir;
    if (!/^\d+$/.test(id) || !dir || !exists(norm(dir))) continue;
    games.push({
      id: `ubisoft:${id}`,
      platform: 'ubisoft',
      name: path.basename(norm(dir)),
      installDir: norm(dir),
      sizeBytes: 0,
      importedMinutes: 0,
      lastPlayed: 0,
      launch: { type: 'url', url: `uplay://launch/${id}/0` },
      art: {},
    });
  }
  return games;
}

/* ---------------- GOG Galaxy ---------------- */

async function detectGog() {
  const rows = await regQuery('HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games');
  const games = [];
  for (const r of rows) {
    const v = r.values;
    if (!v.gameID || !v.gameName || !v.exe) continue;
    games.push({
      id: `gog:${v.gameID}`,
      platform: 'gog',
      name: v.gameName,
      installDir: norm(v.path),
      sizeBytes: 0,
      importedMinutes: 0,
      lastPlayed: 0,
      launch: { type: 'exe', path: norm(v.exe), args: [], cwd: norm(v.workingDir || v.path) },
      art: {},
    });
  }
  return games;
}

/* ---------------- Battle.net, EA, Rockstar (programmes installés) ---------------- */

const PUBLISHERS = [
  { re: /^blizzard/i, platform: 'battlenet', skip: /battle\.net/i },
  { re: /^electronic arts/i, platform: 'ea', skip: /^ea app$|^ea$|origin/i },
  { re: /^rockstar games/i, platform: 'rockstar', skip: /launcher|social club/i },
];

async function detectUninstallList() {
  const roots = [
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  ];
  const games = [];
  for (const root of roots) {
    for (const r of await regQuery(root)) {
      const v = r.values;
      if (!v.DisplayName || !v.Publisher) continue;
      const pub = PUBLISHERS.find((p) => p.re.test(v.Publisher));
      if (!pub || pub.skip.test(v.DisplayName)) continue;
      const icon = (v.DisplayIcon || '').replace(/^"|"$/g, '').replace(/,\s*-?\d+$/, '').replace(/"/g, '');
      if (!/\.exe$/i.test(icon) || !exists(icon) || /uninstall/i.test(icon)) continue;
      const installDir = norm(v.InstallLocation) || path.dirname(icon);
      games.push({
        id: `${pub.platform}:${r.key.split('\\').pop()}`,
        platform: pub.platform,
        name: v.DisplayName,
        installDir,
        sizeBytes: Number.parseInt(v.EstimatedSize, 16) * 1024 || 0,
        importedMinutes: 0,
        lastPlayed: 0,
        launch: { type: 'exe', path: icon, args: [], cwd: path.dirname(icon) },
        art: {},
      });
    }
  }
  return games;
}

async function detectAll(customGames = []) {
  const results = await Promise.allSettled([
    detectSteam(),
    detectEpic(),
    detectRiot(),
    detectUbisoft(),
    detectGog(),
    detectUninstallList(),
  ]);
  const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  for (const c of customGames) {
    all.push({
      importedMinutes: 0,
      lastPlayed: 0,
      sizeBytes: 0,
      art: {},
      ...c,
      platform: 'custom',
      installDir: c.installDir || path.dirname(c.launch.path),
    });
  }
  // Un même jeu peut apparaître deux fois (ex. Uninstall + GOG) : on garde le premier
  const seen = new Set();
  return all.filter((g) => {
    const k = (g.installDir || g.id).toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

module.exports = { detectAll };
