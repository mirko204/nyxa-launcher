// Détection des jeux installés sur Windows : Steam, Epic, Riot, Ubisoft, GOG,
// et quelques éditeurs trouvés dans la liste des programmes installés (Battle.net, EA, Rockstar).
const fs = require('fs');
const path = require('path');
const os = require('os');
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

// Certains raccourcis sont enregistrés en UTF-16 : on gère les deux encodages
function readAnyText(p) {
  try {
    const buf = fs.readFileSync(p);
    if (buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le').slice(1);
    if (buf.length > 1 && buf[1] === 0) return buf.toString('utf16le');
    return buf.toString('utf8').replace(/^\uFEFF/, '');
  } catch {
    return '';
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
function readSteamPlaytime(steamPath,active) {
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
      return { f, mtime, u };
    });
  } catch {
    return result;
  }
  const login = getCI(parseVdf(readText(path.join(steamPath,'config','loginusers.vdf')) || ''),'users');
  const recent = Object.entries(login||{}).find(([id,user])=>/^\d{17}$/.test(id)&&getCI(user,'MostRecent')==='1');
  const selected = Number(active) || (recent && Number(BigInt(recent[0]) & 0xffffffffn));
  users=users.filter(x=>x.mtime && /^\d+$/.test(x.u) && (!selected || Number(x.u)===selected));
  users.sort((a, b) => b.mtime - a.mtime);
  result.account=String(selected || users[0]?.u || '');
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
  const playtime = readSteamPlaytime(steamPath, await regValue('HKCU\\Software\\Valve\\Steam\\ActiveProcess','ActiveUser'));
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
        timeAccount: playtime.account,
        lastPlayed: pt.lastPlayed || 0,
        launch: { type: 'url', url: `steam://rungameid/${appid}` },
        art: {
          // Si une image manque, l'interface essaie les suivantes dans l'ordre
          coverFallbacks: [
            `${cdn}/library_600x900.jpg`,
            `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900_2x.jpg`,
            `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900.jpg`,
          ],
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
        title: it.title,
        cover: imgs.DieselGameBoxTall || imgs.OfferImageTall,
        // Visuel horizontal 16:9 en priorité (2560x1440 sur le catalogue Epic)
        hero: imgs.DieselStoreFrontWide || imgs.OfferImageWide || imgs.DieselGameBox,
        logo: imgs.DieselGameBoxLogo || imgs.ProductLogo,
        description: it.description,
      };
    }
  } catch {}
  return map;
}

const squash = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Dossiers où Windows range les raccourcis (Bureau, OneDrive, menu Démarrer)
function shortcutFolders() {
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  return [
    path.join(home, 'Desktop'),
    path.join(home, 'Bureau'),
    path.join(home, 'OneDrive', 'Desktop'),
    path.join(home, 'OneDrive', 'Bureau'),
    path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop'),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(PROGRAM_DATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ];
}

// Raccourcis Internet (.url) qui lancent un jeu via le launcher Epic
function epicShortcuts() {
  const found = [];
  const walk = (dir, depth) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 2) walk(p, depth + 1);
      else if (e.isFile() && e.name.toLowerCase().endsWith('.url')) {
        const text = readAnyText(p);
        const m = text.match(/URL=com\.epicgames\.launcher:\/\/apps\/([^?\r\n]+)/i);
        if (!m) continue;
        const parts = decodeURIComponent(m[1]).split(':');
        // IconFile pointe en général vers l'exe du jeu : ça donne son dossier
        const icon = (text.match(/IconFile=([^\r\n]+)/i) || [])[1];
        const installDir = icon && /\.exe$/i.test(icon.trim()) ? path.dirname(icon.trim()) : null;
        found.push({ name: path.basename(e.name, '.url'), ns: parts[0], item: parts[1], app: parts[2] || parts[0], installDir });
      }
    }
  };
  for (const d of shortcutFolders()) walk(d, 0);
  return found;
}

// Si on ne connaît pas le dossier du jeu, on le cherche dans les emplacements Epic habituels
function guessEpicDir(name) {
  const want = squash(name);
  const roots = [path.join(os.homedir(), 'Epic Games'), 'C:\\Program Files\\Epic Games', 'D:\\Epic Games', 'D:\\Program Files\\Epic Games', 'E:\\Epic Games'];
  for (const r of roots) {
    let dirs = [];
    try {
      dirs = fs.readdirSync(r, { withFileTypes: true }).filter((d) => d.isDirectory());
    } catch {
      continue;
    }
    const hit = dirs.find((d) => squash(d.name) === want || squash(d.name).startsWith(want) || want.startsWith(squash(d.name)));
    if (hit) return path.join(r, hit.name);
  }
  return null;
}

async function detectEpic() {
  const catalog = readEpicCatalog();
  const byApp = new Map();
  const add = ({ app, ns, item, name, installDir, size, exe }) => {
    if (!app || byApp.has(app.toLowerCase())) return;
    const cat = catalog[`${ns}:${item}`] || {};
    const title = name || cat.title || (installDir && path.basename(installDir)) || app;
    let dir = installDir && exists(installDir) ? installDir : guessEpicDir(title);
    if (app.toLowerCase() === 'sugar' && dir) {
      if (/[\\/]Binaries[\\/]Win64[\\/]?$/i.test(dir)) dir = path.resolve(dir, '..', '..');
      if (!exe && exists(path.join(dir, 'Binaries', 'Win64', 'Launcher.exe')))
        exe = 'Binaries/Win64/Launcher.exe';
    }
    const launchId = ns && item ? `${ns}%3A${item}%3A${app}` : app;
    byApp.set(app.toLowerCase(), {
      id: `epic:${app}`,
      rocket: app.toLowerCase() === "sugar" ? { ns, exe } : undefined,
      platform: 'epic',
      name: title,
      installDir: dir,
      sizeBytes: Number(size || 0),
      importedMinutes: 0,
      lastPlayed: 0,
      launch: { type: 'url', url: `com.epicgames.launcher://apps/${launchId}?action=launch`, silentParam: '&silent=true' },
      art: Object.fromEntries(['cover', 'hero', 'logo'].filter((k) => cat[k]).map((k) => [k, cat[k]])),
    });
  };

  // 1. Fichiers .item du launcher (emplacement par défaut ou celui indiqué dans le registre)
  const dataPath = await regValue('HKLM\\SOFTWARE\\WOW6432Node\\Epic Games\\EpicGamesLauncher', 'AppDataPath');
  const dirs = [dataPath && path.join(norm(dataPath), 'Manifests'), path.join(PROGRAM_DATA, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')].filter(Boolean);
  for (const dir of dirs) {
    let files = [];
    try {
      files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.item'));
    } catch {
      continue;
    }
    for (const f of files) {
      try {
        const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        if (!m.DisplayName || !m.AppName || m.bIsIncompleteInstall) continue;
        const cats = (m.AppCategories || []).map((c) => String(c).toLowerCase());
        if (cats.length && !cats.includes('games')) continue;
        add({ app: m.AppName, exe: m.LaunchExecutable, ns: m.CatalogNamespace, item: m.CatalogItemId, name: m.DisplayName, installDir: norm(m.InstallLocation), size: m.InstallSize });
      } catch {}
    }
  }

  // 2. Liste des installations tenue par le launcher
  try {
    const dat = JSON.parse(readText(path.join(PROGRAM_DATA, 'Epic', 'UnrealEngineLauncher', 'LauncherInstalled.dat')) || '{}');
    for (const i of dat.InstallationList || []) {
      if (/^UE_/i.test(i.AppName || i.ArtifactId || '')) continue; // Unreal Engine, pas un jeu
      add({ app: i.AppName || i.ArtifactId, ns: i.NamespaceId, item: i.ItemId, installDir: norm(i.InstallLocation) });
    }
  } catch {}

  // 3. Raccourcis du Bureau et du menu Démarrer
  for (const sc of epicShortcuts()) add(sc);

  return [...byApp.values()];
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

module.exports = { detectAll, readSteamPlaytime };
