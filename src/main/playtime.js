// A platform total already includes older sessions. Keep a position in the
// local history and add only time recorded after that snapshot.
function snapshot(game, data, ownMs) {
  const manual = data.overrides[game.id]?.clock;
  const imported = Math.round((game.importedMinutes || 0) * 60000);
  const saved = data.clocks?.[game.id];
  const account = game.timeAccount || '';
  const base = manual || (saved && (!account || saved.account === account) ? saved : null);
  if (!base) return { playMs: Math.max(ownMs, imported), timeSource: imported > ownMs ? 'Steam' : 'Myrix' };
  const elapsed = Math.max(0, ownMs - base.local);
  const playMs = base.total + elapsed;
  return {
    playMs,
    timeSource: (manual ? 'Manuel' : base.source || 'Steam') + (elapsed ? ' + Myrix' : ''),
    manualTime: !!manual,
  };
}
function syncClock(game, data, ownMs) {
  if (game.platform !== 'steam' || !Number.isFinite(game.importedMinutes) || game.importedMinutes <= 0)
    return;
  const total = Math.round(game.importedMinutes * 60000);
  const clocks = (data.clocks ??= {});
  const prev = clocks[game.id];
  const account = game.timeAccount || '';
  if (prev?.account === account && prev.total >= total) return;
  clocks[game.id] = { account, total, local: ownMs };
}
function localTime(data, id) {
  return data.sessions.reduce((sum, s) => (s.gameId === id ? sum + Math.max(0, s.end - s.start) : sum), 0);
}
function setTime(data, id, minutes) {
  if (minutes !== null && (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > 60000000))
    throw Error('Durée invalide');
  const o = (data.overrides[id] ??= {});
  if (minutes === null) delete o.clock;
  else o.clock = { total: minutes * 60000, local: localTime(data, id) };
}
module.exports = { snapshot, syncClock, localTime, setTime };
