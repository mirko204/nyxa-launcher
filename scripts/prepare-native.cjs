const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const target = path.resolve(__dirname, '../native/ffmpeg.exe');
const sha = 'ed8f66cb877087a96f5bbb40a2944f0e764f2ad8870d5cb647360d912e62bc07';
const hash = (x) => crypto.createHash('sha256').update(x).digest('hex');
const name = 'ffmpeg-9.1-essentials_build';
const zipSha = 'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd';

async function prepare() {
  if (process.platform === 'win32') { await require('./pad-deps.cjs')(); require('./build-audio.cjs'); require('./build-epic.cjs'); }
  if (fs.existsSync(target) && hash(fs.readFileSync(target)) === sha) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'myrix-build-'));
  const zip = path.join(dir, 'ffmpeg.zip');
  try {
    const response = await fetch('https://github.com/GyanD/codexffmpeg/releases/download/9.1/' + name + '.zip', {
      signal: AbortSignal.timeout(180000),
    });
    if (!response.ok) throw Error('Téléchargement de FFmpeg impossible, HTTP ' + response.status);
    const archive = Buffer.from(await response.arrayBuffer());
    if (hash(archive) !== zipSha) throw Error('Archive FFmpeg inattendue');
    fs.writeFileSync(zip, archive);
    const entry = name + '/bin/ffmpeg.exe';
    const binary = process.platform === 'win32'
      ? execFileSync('tar.exe', ['-xOf', zip, entry], {maxBuffer: 256 * 1024 * 1024})
      : execFileSync('unzip', ['-p', zip, entry], {maxBuffer: 256 * 1024 * 1024});
    if (hash(binary) !== sha) throw Error('Empreinte de FFmpeg incorrecte');
    fs.writeFileSync(target, binary);
  } finally {
    fs.rmSync(dir, {recursive:true, force:true});
  }
}
prepare().catch(err => { console.error(err); process.exitCode = 1; });
