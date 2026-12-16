function lastSegments(names, sec) {
  return names
    .filter((x) => /^\d{8}\.mkv$/.test(x))
    .sort()
    .slice(-Math.ceil(sec / 2) - 1, -1);
}
function profile(o = {}) {
  const p = {};
  if (Number.isInteger(o.volume) && o.volume >= 0 && o.volume <= 100) p.volume = o.volume;
  if (['eco', 'balanced', 'game', 'pro'].includes(o.plan)) p.plan = o.plan;
  if (Array.isArray(o.apps))
    p.apps = o.apps
      .filter(
        (x) =>
          ['Discord', 'Spotify', 'chrome'].includes(x?.name) &&
          Number.isInteger(x.volume) &&
          x.volume >= 0 &&
          x.volume <= 100,
      )
      .slice(0, 3);
  if (o.quiet === true) p.quiet = true;
  if ([15, 30, 60, 120, 300, 600].includes(o.duration)) p.duration = o.duration;
  return p;
}
function chooseArt(current, prev = {}) {
  return Object.fromEntries(['hero', 'logo', 'tile'].map((k) => [k, current[k] || prev?.[k] || null]));
}
function range(from, to) {
  const a = Number(from),
    b = Number(to);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b <= a || b > 86400)
    throw Error('Vérifie les temps de début et de fin.');
  return [a, b - a];
}
function statSummary(values) {
  return values.length
    ? {
        cpu: Math.round(values.reduce((a, v) => a + v.cpu, 0) / values.length),
        ram: Math.max(...values.map((v) => v.ram)),
      }
    : null;
}
module.exports = { lastSegments, profile, chooseArt, range, statSummary };
