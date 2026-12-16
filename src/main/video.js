const fs = require('fs'),
  path = require('path'),
  { spawn } = require('child_process'),
  { app, desktopCapturer } = require('electron');
const { range } = require('./core');
const ff =
  process.platform === 'win32'
    ? path.join(
        app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '../..'),
        'native',
        'ffmpeg.exe',
      )
    : 'ffmpeg';
function run(args, cwd, pipe = false) {
  const proc = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], {
    cwd,
    windowsHide: true,
    stdio: [pipe ? 'pipe' : 'ignore', pipe ? 'pipe' : 'ignore', 'pipe'],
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
module.exports = function ({ h, data, send, notify, captures, gameRunningName, fileSafe, overlayToast }) {
  let job = null,
    busy = false,
    source = '';
  const cache = path.join(app.getPath('userData'), 'clip-buffer');
  fs.mkdirSync(cache, { recursive: true });
  // Clean only our own segment directories after an interrupted session.
  for (const name of fs.readdirSync(cache)) {
    if (/^part-[a-zA-Z0-9]{6}$/.test(name))
      fs.rm(path.join(cache, name), { recursive: true, force: true }, () => {});
  }
  const target = (ext) => {
    const dir = captures.myrixFolders().video;
    fs.mkdirSync(dir, { recursive: true });
    return path.join(
      dir,
      fileSafe(gameRunningName()) + '_' + new Date().toISOString().replace(/[:.]/g, '-') + ext,
    );
  };
  const saved = (file) => {
    send('captures:changed');
    overlayToast?.('Clip enregistré');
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
    const dir = fs.mkdtempSync(path.join(cache, 'part-'));
    const file = replay ? '%08d.mkv' : target('.webm');
    const args = [
      '-f',
      'matroska',
      '-probesize',
      '32768',
      '-analyzeduration',
      '100000',
      '-i',
      'pipe:0',
      '-c',
      'copy',
      ...(replay
        ? [
            '-f',
            'segment',
            '-segment_time',
            '1',
            '-segment_list',
            'pipe:1',
            '-segment_list_type',
            'csv',
            '-reset_timestamps',
            '1',
          ]
        : []),
      file,
    ];
    const j = (job = { ...run(args, dir, true), file, dir, replay, length, started: Date.now() });
    j.done.catch(() => {
      if (job === j && !j.ending) send('video:error');
    });
    if (replay) {
      j.parts = [];
      const lines = require('node:readline').createInterface({ input: j.proc.stdout });
      lines.on('line', (line) => {
        const [file, start, end] = line.split(',');
        if (!/^\d{8}\.mkv$/.test(file) || !Number.isFinite(+start) || !Number.isFinite(+end)) return;
        j.parts.push({ file, start: +start, end: +end });
        // Keep only the requested window plus one keyframe for the cut.
        while (!busy && j.parts.length > 1 && j.parts[0].end < +end - length - 1) {
          fs.unlink(path.join(dir, j.parts.shift().file), () => {});
        }
      });
    }
  });
  h('video:write', async (buf) => {
    if (
      !job ||
      job.proc.stdin.destroyed ||
      !(buf instanceof ArrayBuffer) ||
      buf.byteLength > 48 * 1024 * 1024
    )
      throw Error('Flux vidéo indisponible');
    await new Promise((ok, fail) => job.proc.stdin.write(Buffer.from(buf), (e) => (e ? fail(e) : ok())));
  });
  async function finish() {
    const j = job;
    if (!j) return;
    if (j.ending) return j.ending;

    j.ending = (async () => {
      j.proc.stdin.end();
      try {
        await j.done;
        if (!j.replay) return saved(j.file);
      } finally {
        job = null;
        if (!busy) fs.rm(j.dir, { recursive: true, force: true, maxRetries: 3 }, () => {});
      }
    })();
    return j.ending;
  }
  h('video:end', finish);
  async function saveReplay() {
    const j = job;
    if (!j?.replay || j.ending) throw Error('Clips en attente du jeu.');
    if (busy) throw Error('Sauvegarde déjà en cours.');
    busy = true;
    try {
      const pressed = (Date.now() - j.started) / 1000;
      const last = j.parts.length;
      // Let the muxer close the segment containing the key press.
      const deadline = Date.now() + 2400;
      while (!j.ending && Date.now() < deadline && j.parts.length === last)
        await new Promise((resolve) => setTimeout(resolve, 80));
      if (!j.parts.length) throw Error('Mémoire tampon en préparation.');
      const latest = j.parts.at(-1).end;
      const end = pressed < latest - 4 ? latest : Math.min(pressed, latest);
      const parts = j.parts.filter((p) => p.start < end && p.end > end - j.length);
      if (!parts.length) throw Error('Aucun segment disponible.');
      await fs.promises.writeFile(
        path.join(j.dir, 'list.txt'),
        parts.map((p) => 'file ' + p.file).join('\n'),
      );
      const out = target('.webm');
      await run(
        [
          '-f',
          'concat',
          '-safe',
          '1',
          '-i',
          'list.txt',
          '-t',
          String(Math.max(0.05, end - parts[0].start)),
          '-c',
          'copy',
          out,
        ],
        j.dir,
      ).done;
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
    busy: () => !!job || exporting || busy,
    pick: async () => {
      const all = await sources();
      return source ? all.find((s) => s.id === source) : all.find((s) => s.id.startsWith('screen:'));
    },
  };
};
