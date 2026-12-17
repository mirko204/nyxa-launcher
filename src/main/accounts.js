const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const clock = require('./playtime');
const minute = 60000;
const normalized = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
function duration(text) {
  const raw = text.toLowerCase().trim().replace(/\s+/g, '').replace(',', '.');
  const m =
    /^(?:(\d{1,4})(?:jours?|days?|j|d))?(?:(\d{1,5}(?:\.\d{1,2})?)(?:heures?|hours?|hrs?|h))?(?:(\d{1,3})(?:minutes?|mins?|m))?(?:(\d{1,2})(?:secondes?|seconds?|sec|s))?$/.exec(
      raw,
    );
  if (
    !m ||
    !raw ||
    (m[1] && +m[2] >= 24) ||
    (m[2] && +m[3] >= 60) ||
    +m[4] >= 60 ||
    (m[2]?.includes('.') && m[3])
  )
    return null;
  const minutes = Math.round((+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0));
  return minutes > 0 && minutes < 10000000 ? minutes : null;
}
// Use geometry instead of OCR reading order. Never pair a title with a
// duration from another row, or infer hours from size or last-used columns.
function parseLibrary(raw, games) {
  const words = [];
  for (const line of raw.split(/\r?\n/)) {
    const parts = line.split('\t');
    if (parts.length !== 5) continue;
    const [x, y, w, h] = parts.slice(0, 4).map(Number);
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue;
    words.push({ x, y: y + h / 2, w, h, text: parts[4] });
  }
  const rows = [];
  for (const word of words.sort((a, b) => a.y - b.y)) {
    let row = rows.at(-1);
    if (!row || word.y - row.y > Math.max(4, Math.min(row.h, word.h) * 0.65)) {
      row = { y: word.y, h: word.h, cells: [] };
      rows.push(row);
    }
    row.cells.push(word);
  }
  for (const row of rows) {
    const columns = [];
    for (const word of row.cells.sort((a, b) => a.x - b.x)) {
      const col = columns.at(-1);
      if (col && word.x - col.right < 1.4 * word.h) {
        col.text += ' ' + word.text;
        col.right = word.x + word.w;
      } else columns.push({ x: word.x, right: word.x + word.w, text: word.text });
    }
    row.cols = columns;
  }
  const heading = rows
    .flatMap((row) => row.cols.map((c) => ({ ...c, y: row.y })))
    .find((c) => /^(tempsdejeu|tempsjoue|playtime|timeplayed|hoursplayed)$/.test(normalized(c.text)));
  if (!heading) return [];
  const results = new Map();
  for (const row of rows) {
    if (row.y <= heading.y) continue;
    const times = row.cols
      .filter((c) => c.x >= heading.x - 80 && c.x <= heading.right + 40)
      .map((c) => duration(c.text))
      .filter(Boolean);
    if (times.length !== 1) continue;
    const matches = games.filter(
      (g) =>
        g.platform === 'epic' &&
        row.cols.some((c) => c.x < heading.x && normalized(c.text) === normalized(g.name)),
    );
    if (matches.length !== 1) continue;
    const g = matches[0];
    results.set(g.id, results.has(g.id) ? null : { id: g.id, name: g.name, minutes: times[0] });
  }
  return [...results.values()].filter(Boolean);
}
function importTime(data, g, minutes, auto, now) {
  if (!g || g.platform !== 'epic' || !Number.isInteger(minutes) || minutes <= 0) return false;
  const old = data.clocks?.[g.id];
  const total = minutes * minute;
  const local = clock.localTime(data, g.id);
  if (auto) {
    if (data.overrides[g.id]?.clock || old?.source !== 'Epic Games' || !old.readAt || total <= old.total)
      return false;
    if (total - old.total > Math.min(now - old.readAt + 2 * minute, local - old.local + 5 * minute))
      return false;
  } else if (data.overrides[g.id]) delete data.overrides[g.id].clock;
  data.clocks ??= {};
  data.clocks[g.id] = { source: 'Epic Games', total, local, readAt: now, account: '' };
  return true;
}
function create({
  data,
  games,
  exe,
  save,
  changed,
  busy,
  read = async (auto) =>
    (
      await exec(exe, [auto ? '--active' : '--read'], {
        windowsHide: true,
        timeout: 14000,
        maxBuffer: 512000,
      })
    ).stdout,
}) {
  let preview = [],
    reading = false,
    expires = 0;
  const info = () => ({
    auto: !!data.epicAuto,
    preview: expires > Date.now() ? preview : [],
    synced: games()
      .filter(
        (g) =>
          g.platform === 'epic' &&
          data.clocks?.[g.id]?.source === 'Epic Games' &&
          !data.overrides[g.id]?.clock,
      )
      .map((g) => ({ id: g.id, name: g.name, date: data.clocks[g.id].readAt })),
  });
  async function run(action, id) {
    if (action === 'info') return info();
    if (action === 'toggle') {
      data.epicAuto = !data.epicAuto;
      save();
      return info();
    }
    if (action === 'apply') {
      const item = preview.find((row) => row.id === id);
      if (
        !item ||
        expires <= Date.now() ||
        busy() ||
        !importTime(
          data,
          games().find((g) => g.id === id),
          item.minutes,
          false,
          Date.now(),
        )
      )
        return { ...info(), error: 'expired' };
      preview = preview.filter((row) => row !== item);
      save();
      changed();
      return info();
    }
    const auto = action === 'auto';
    if (!auto && action !== 'read') throw Error('Action inconnue');
    if (auto && (!data.epicAuto || !info().synced.length)) return;
    if (reading || busy()) return { ...info(), error: 'busy' };
    reading = true;
    if (!auto) preview = [];
    try {
      const raw = await read(auto);
      if (busy() || (auto && !data.epicAuto)) return { ...info(), error: 'busy' };
      const rows = parseLibrary(raw, games());
      if (!rows.length)
        return {
          ...info(),
          error: ['closed', 'language', 'unavailable'].includes(raw.trim()) ? raw.trim() : 'empty',
        };
      if (auto) {
        const updated = rows.map((item) =>
          importTime(
            data,
            games().find((g) => g.id === item.id),
            item.minutes,
            true,
            Date.now(),
          ),
        );
        if (updated.some(Boolean)) {
          save();
          changed();
        }
      } else {
        preview = rows;
        expires = Date.now() + 5 * minute;
      }
      return info();
    } catch {
      return { ...info(), error: 'unavailable' };
    } finally {
      reading = false;
    }
  }
  return run;
}
module.exports = { duration, parseLibrary, importTime, create };
