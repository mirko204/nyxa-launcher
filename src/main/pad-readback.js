// XInput exposes signed shorts even for a quantized stick. Invert sticks.cpp
// exactly (including Y orientation) and reject any value outside that grid.
function level(raw, bits, y) {
  if (!Number.isInteger(raw) || raw < -32768 || raw > 32767) return null;
  if (!bits) return raw;
  const half = 2 ** (bits - 1),
    signed = y ? -raw : raw;
  const span = half - (signed >= 0 ? 1 : 0),
    scale = raw < 0 ? 32768 : 32767;
  const step = Math.round((Math.abs(raw) * span) / scale);
  if (Math.round((step * scale) / span) !== Math.abs(raw)) return null;
  return half + Math.sign(signed) * step;
}

function meter(bits, revision) {
  const depths = [bits[0], bits[0], bits[1], bits[1]];
  const seen = depths.map((b) => (b ? new Uint8Array(2 ** b) : null));
  const counts = depths.map((b) => (b ? 0 : null));
  let sample = null,
    last = 0;
  return {
    read(line, now = performance.now()) {
      if (!/^\d+ \d+ \d+( -?\d+){4}$/.test(line)) return;
      const [source, slot, rev, ...axes] = line.split(' ').map(Number);
      if (rev !== revision || source > 3 || slot > 3 || source === slot) return;
      const levels = axes.map((raw, i) => level(raw, depths[i], i % 2));
      if (levels.includes(null)) return;
      levels.forEach((v, i) => {
        if (seen[i] && !seen[i][v]) {
          seen[i][v] = 1;
          counts[i]++;
        }
      });
      sample = { source, slot, axes, levels, bits, revision };
      last = now;
      return true;
    },
    snapshot(now = performance.now()) {
      if (!sample || now - last > 750) return null;
      return {
        ...sample,
        counts: counts.slice(),
        marks: seen.map((a) => (a?.length === 256 ? a.slice() : null)),
      };
    },
  };
}
module.exports = { level, meter };
