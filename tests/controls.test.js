const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs');
test('game starts arm replay once and do not replace manual capture', () => {
  const { decision } = require('../src/renderer/controls');
  const s = { autoReplay: true, running: true };
  assert.equal(decision(s), 'start');
  for (const opt of [
    { paused: true },
    { autoReplay: false },
    { manual: true },
    { automatic: true },
    { running: false },
  ])
    assert.equal(decision({ ...s, ...opt }), null);
  assert.equal(decision({ ...s, running: false, automatic: true }), 'stop');
  assert.equal(decision({ ...s, running: false, manual: true }), null);
});
test('stick range has exact level count, zero, both endpoints and independent profiles', () => {
  const { pair, profile } = require('../src/renderer/controls');
  for (let bits = 8; bits <= 12; bits++) {
    const p = { bits, zone: 0, curve: 1 };
    const set = new Set();
    for (let x = -32768; x <= 32767; x++) set.add(pair(x / (x < 0 ? 32768 : 32767), 0, p)[0]);
    assert.equal(set.size, 2 ** bits);
    for (const n of [-1, 0, 1]) assert(set.has(n));
  }
  const s = {
    stickProfiles: {
      global: [
        { zone: 10, bits: 8, curve: 2 },
        { bits: 12, zone: 0, curve: 1 },
      ],
      abc: [{ bits: 11 }, { bits: 9 }],
    },
  };
  assert.deepEqual(
    profile(s, 'abc').map((p) => p.bits),
    [11, 9],
  );
  const [l, r] = profile(s, 'other');
  assert.deepEqual(pair(0.06, 0.06, l), [0, 0]);
  assert(pair(0.5, 0, l)[0] < pair(0.5, 0, r)[0]);
  assert.deepEqual(pair(0.2345, -0.511, { bits: 0, zone: 0, curve: 1 }), [0.2345, -0.511]);
});
test('no applications tab, Spotify and automatic replay available', () => {
  const hub = fs.readFileSync(require.resolve('../src/renderer/hub'), 'utf8');
  assert.doesNotMatch(hub, /tab:apps|case 'apps'|apps: \['grid'/);
  assert.match(hub, /spotify:/);
  assert.match(hub, /autoReplay/);
});
test('Spotify reads personal and older playlist formats and blocks invalid track ids', () => {
  const { tracks, request } = require('../src/main/spotify');
  const item = { id: 'a'.repeat(22), type: 'track', name: 'A', artists: [] };
  assert.equal(tracks([{ item }, { track: item }, item, null, { item: null }]).length, 3);
  assert.throws(() => request('track', 'bad/path'));
  assert.throws(() => request('arbitrary', 'x'));
  assert.equal(request('seek', 2000).method, 'PUT');
});
test('mixer groups sessions without changing the source list', () => {
  const { group } = require('../src/renderer/mix');
  const sessions = [1, 2].map((id) => ({
    id,
    kind: 'App',
    name: 'Discord',
    mute: id === 1,
    volume: id * 25,
  }));
  const grouped = group(sessions);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].volume, 50);
  assert.equal(grouped[0].mute, false);
  assert.equal(sessions.length, 2);
});
test('EQ link preserves original file, is idempotent and can be reverted', () => {
  const { link } = require('../src/main/eq-link');
  const base = 'Preamp: -1 dB\r\n',
    target = 'C:\\Users\\me\\Myrix-EQ.txt';
  const linked = link(base, target, true);
  assert.equal(link(linked, target, true), linked);
  assert.equal(link(linked, target, false), base);
  assert.throws(() => link(base, 'a\nInclude: x', true));
});
test('Spotify sign-in checks local state, PKCE, token storage and logout', async (t) => {
  const dir = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'mx-spotify-'));
  const crypto = require('node:crypto');
  let url;
  const service = require('../src/main/spotify').create({
    app: { getPath: () => dir },
    shell: {
      openExternal: async (u) => {
        url = new URL(u);
        const target = new URL(url.searchParams.get('redirect_uri'));
        target.searchParams.set('code', 'test');
        target.searchParams.set('state', 'invalid');
        assert.equal((await fetch(target)).status, 400);
        target.searchParams.set('state', url.searchParams.get('state'));
        assert.equal((await fetch(target)).status, 200);
      },
    },
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s).reverse() },
    fetch: async (u, init) => {
      assert.equal(u, 'https://accounts.spotify.com/api/token');
      assert.equal(
        crypto.createHash('sha256').update(init.body.get('code_verifier')).digest('base64url'),
        url.searchParams.get('code_challenge'),
      );
      return {
        ok: true,
        json: async () => ({ access_token: 'example-only', refresh_token: 'never-sent', expires_in: 3600 }),
      };
    },
  });
  t.after(() => {
    service.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await service.call({ action: 'connect', value: 'a'.repeat(32) });
  assert.equal((await service.call({ action: 'info' })).connected, true);
  await service.call({ action: 'logout' });
  assert.deepEqual(fs.readdirSync(dir), []);
});
