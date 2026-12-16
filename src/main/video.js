const fs = require('fs'),
  path = require('path'),
  { spawn } = require('child_process'),
  { app, desktopCapturer } = require('electron');
const { lastSegments, range } = require('./core');
const ff =
  process.platform === 'win32'
    ? path.join(app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '../..'), 'native', 'ffmpeg.exe')
    : 'ffmpeg';
function run(args, cwd, pipe = false) {
  const proc = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], {
    cwd,
    windowsHide: true,
    stdio: [pipe ? 'pipe' : 'ignore', 'ignore', 'pipe'],
  });
  let message = '';
  proc.stderr.on('data', (d) => (message = (message + d).slice(-600)));
  const done = new Promise((res, rej) => {
    proc.once('error', rej);
    proc.once('close', (code) => (code === 0 ? res() : rej(Error(message || 'Encodage interrompu'))));
  });
  proc.stdin?.on('error', () => {});
  done.catch(() => {});
  return { proc, done };
}
module.exports = function ({ h, data, send, notify, captures, gameRunningName, fileSafe }) {
  let job = null,
    busy = false,
    source = '';
  const target = (ext) => {
    const dir = captures.myrixFolders().video;
    fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, fileSafe(gameRunningName()) + '_' + new Date().toISOString().replace(/[:.]/g, '-') + ext);
  };
  const saved = (file) => {
    send('captures:changed');
    notify('Clip enregistré', path.basename(file));
    return file;
  };
  const sources = () =>
    desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } });
  h('video:sources', async () => (await sources()).map((s) => ({ id: s.id, name: s.name })));
  h('video:source', (id) => {
    source = String(id || '');
  });
  h('video:begin', (replay, seconds) => {
    if (job) throw Error('Enregistrement en cours');
    const length = [15, 30, 60, 120, 300, 600].includes(seconds) ? seconds : 30;
    const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'myrix-clip-'));
    const file = replay ? '%08d.mkv' : target('.webm');
    const args = [
      '-i',
      'pipe:0',
      '-c',
      'copy',
      ...(replay ? ['-f', 'segment', '-segment_time', '2', '-reset_timestamps', '1'] : []),
      file,
    ];
    const j = (job = { ...run(args, dir, true), file, dir, replay, length, started: Date.now() });
    j.done.catch(() => {
      if (job === j && !j.ending) send('video:error');
    });
    if (replay)
      j.timer = setInterval(() => {
        if (busy) return;
        fs.readdir(dir, (err, list) => {
          if (!err && !busy)
            for (const x of list
              .filter((x) => /^\d{8}\.mkv$/.test(x))
              .sort()
              .slice(0, -Math.ceil(length / 2) - 5))
              fs.unlink(path.join(dir, x), () => {});
        });
      }, 4000);
  });
  h('video:write', async (buf) => {
    if (!job || job.proc.stdin.destroyed || !(buf instanceof ArrayBuffer) || buf.byteLength > 48 * 1024 * 1024)
      throw Error('Flux vidéo indisponible');
    await new Promise((ok, fail) => job.proc.stdin.write(Buffer.from(buf), (e) => (e ? fail(e) : ok())));
  });
  async function finish() {
    const j = job;
    if (!j) return;
    if (j.ending) return j.ending;
    clearInterval(j.timer);
    j.ending = (async () => {
      j.proc.stdin.end();
      try {
        await j.done;
        if (!j.replay) return saved(j.file);
      } finally {
        job = null;
        if (!busy) fs.rm(j.dir, { recursive: true, force: true }, () => {});
      }
    })();
    return j.ending;
  }
  h('video:end', finish);
  async function saveReplay() {
    const j = job;
    if (!j?.replay || busy) throw Error('Active le replay et attends quelques secondes.');
    busy = true;
    try {
      const list = lastSegments(await fs.promises.readdir(j.dir), j.length);
      if (!list.length) throw Error('Attends la fin du premier segment.');
      await fs.promises.writeFile(path.join(j.dir, 'list.txt'), list.map((f) => 'file ' + f).join('\n'));
      const out = target('.webm');
      await run(['-f', 'concat', '-safe', '1', '-i', 'list.txt', '-c', 'copy', out], j.dir).done;
      return saved(out);
    } finally {
      busy = false;
      if (job !== j) fs.rm(j.dir, { recursive: true, force: true }, () => {});
    }
  }
  h('video:save', saveReplay);
  let exporting = false;
  h('video:export', async (file, start, end, vertical, quality) => {
    if (exporting) throw Error('Export en cours');
    if (!captures.scan(data.settings.captureFolders).items.some((c) => c.type === 'video' && c.path === file))
      throw Error('Clip introuvable');
    const [from, len] = range(start, end),
      out = target('.mp4');
    exporting = true;
    try {
      await run(
        [
          '-ss',
          String(from),
          '-protocol_whitelist',
          'file,pipe',
          '-i',
          file,
          '-t',
          String(len),
          ...(vertical
            ? ['-vf', 'crop=trunc(min(iw\\,ih*9/16)/2)*2:trunc(min(ih\\,iw*16/9)/2)*2,scale=1080:1920']
            : []),
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          quality === 18 ? '18' : '23',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-movflags',
          '+faststart',
          out,
        ],
        path.dirname(out),
      ).done;
      return saved(out);
    } finally {
      exporting = false;
    }
  });
  return {
    finish,
    saveReplay,
    status: () =>
      job ? { replay: job.replay, length: job.length, started: job.started, ending: !!job.ending } : null,
    active: () => !!job,
    busy: () => !!job || exporting,
    pick: async () => {
      const all = await sources();
      return source ? all.find((s) => s.id === source) : all.find((s) => s.id.startsWith('screen:'));
    },
  };
};
