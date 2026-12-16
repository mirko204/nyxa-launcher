const test = require('node:test'),
  assert = require('node:assert/strict');
const { spawnSync, execFileSync } = require('node:child_process'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const ready = process.platform !== 'win32' && spawnSync('ffmpeg', ['-version']).status === 0;
test(
  'streamed recording, saved replay and vertical export on a synthetic WebM',
  { skip: !ready, timeout: 30000 },
  async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'myrix-test-'));
    const calls = {},
      electron = require.resolve('electron');
    require.cache[electron] = {
      loaded: true,
      exports: { desktopCapturer: {}, app: { isPackaged: false, getPath: () => dir } },
    };
    const video = require('../src/main/video')({
      h: (k, f) => (calls[k] = f),
      data: { settings: {} },
      send: () => {},
      notify: () => {},
      captures: {
        myrixFolders: () => ({ video: dir }),
        scan: () => ({ items: fs.readdirSync(dir).map((name) => ({ type: 'video', path: path.join(dir, name) })) }),
      },
      gameRunningName: () => 'A',
      fileSafe: (x) => x,
    });
    t.after(async () => {
      await video.finish().catch(() => {});
      fs.rmSync(dir, { recursive: true, force: true });
    });
    const buf = execFileSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=s=320x180:r=15',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=300',
        '-t',
        '9',
        '-c:v',
        'libvpx',
        '-b:v',
        '500k',
        '-g',
        '30',
        '-c:a',
        'libopus',
        '-f',
        'webm',
        'pipe:1',
      ],
      { maxBuffer: 5e6 },
    );
    const feed = async () => {
      for (let i = 0; i < buf.length; i += 65536)
        await calls['video:write'](Uint8Array.from(buf.subarray(i, i + 65536)).buffer);
    };
    calls['video:begin'](false, 30);
    await feed();
    const file = await calls['video:end']();
    assert.ok(fs.statSync(file).size > 50000);
    const mp4 = await calls['video:export'](file, 1, 1.5, true, 23);
    const dims = execFileSync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v',
      '-show_entries',
      'stream=width,height',
      '-of',
      'csv=p=0',
      mp4,
    ])
      .toString()
      .trim();
    assert.equal(dims, '1080,1920');
    calls['video:begin'](true, 15);
    await feed();
    await new Promise((resolve) => setTimeout(resolve, 450));
    const clip = await calls['video:save']();
    assert.ok(fs.statSync(clip).size > 10000);
    await calls['video:end']();
  },
);
