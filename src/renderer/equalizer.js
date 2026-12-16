const myrixEQ = (() => {
  const frequencies = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const presets = {
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bass: [6, 6, 4, 2, 0, -1, 0, 0, 1, 1],
    clear: [-3, -2, -1, -1, 0, 1, 3, 3, 2, 1],
    fps: [-5, -4, -3, -1, 1, 2, 4, 4, 2, 0],
    music: [3, 3, 2, 0, -1, 0, 1, 2, 3, 2],
    cinema: [5, 4, 2, 0, -2, 0, 2, 2, 3, 2],
  };
  const curve = (name, custom = []) =>
    frequencies.map((_, i) => {
      const v = name === 'custom' ? custom?.[i] : Object.hasOwn(presets, name) ? presets[name][i] : 0;
      return Number.isFinite(v) ? Math.round(Math.max(-12, Math.min(12, v))) : 0;
    });
  const preamp = (values) => -Math.max(0, ...values);
  function exportText(raw) {
    const values = curve('custom', raw);
    return (
      [
        'Preamp: ' + preamp(values) + ' dB',
        ...frequencies.map(
          (f, i) => 'Filter ' + (i + 1) + ': ON PK Fc ' + f + ' Hz Gain ' + values[i] + ' dB Q 1.41',
        ),
      ].join('\r\n') + '\r\n'
    );
  }
  return { frequencies, curve, preamp, exportText };
})();
if (typeof module !== 'undefined') module.exports = myrixEQ;
