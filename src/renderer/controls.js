const controls = (() => {
  function decision({ running, autoReplay, paused, automatic, manual }) {
    if (manual) return null;
    if (!running || !autoReplay) return automatic ? 'stop' : null;
    return !paused && !automatic ? 'start' : null;
  }
  function profile(s, id) {
    const all = s.stickProfiles || {},
      values = all[id] || all.global;
    return [0, 1].map((i) => {
      const d = values?.[i] || { bits: s.stickBits ?? 0, zone: s.stickZone ?? 0, curve: s.stickCurve ?? 1 };
      return {
        bits: [8, 9, 10, 11, 12].includes(d.bits) ? d.bits : 0,
        zone: Number.isInteger(d.zone) ? Math.max(0, Math.min(45, d.zone)) : 0,
        curve: [0.5, 1, 1.5, 2].includes(d.curve) ? d.curve : 1,
      };
    });
  }
  function pair(x, y, { zone, bits, curve }) {
    const r = Math.hypot(x, y),
      z = zone / 100;
    if (r <= z) return [0, 0];
    const k = r >= 1 ? 1 : Math.pow((r - z) / (1 - z), curve) / r;
    return [x, y].map((a) => {
      const v = Math.max(-1, Math.min(1, a * k));
      if (!bits) return v;
      const n = 2 ** (bits - 1) - (v >= 0 ? 1 : 0);
      return (Math.sign(v) * Math.round(Math.abs(v) * n)) / n || 0;
    });
  }
  function selectBits(settings, id, bits) {
    if (![0, 8, 9, 10, 11, 12].includes(bits)) throw Error('Résolution incorrecte.');
    return profile(settings, id).map((stick) => ({ ...stick, bits }));
  }
  return { decision, pair, profile, selectBits };
})();
if (typeof module !== 'undefined') module.exports = controls;
