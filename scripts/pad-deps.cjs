const fs = require('node:fs'),
  path = require('node:path');
const { execFileSync } = require('node:child_process');
module.exports = async () => {
  const cwd = path.resolve(__dirname, '..'),
    dir = path.join(cwd, '.pad-build');
  fs.mkdirSync(dir, { recursive: true });
  const res = await fetch('https://registry.npmjs.org/vigemclient/-/vigemclient-1.5.3.tgz', {
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw Error('ViGEmClient manquant');
  const data = Buffer.from(await res.arrayBuffer());
  if (
    require('node:crypto').createHash('sha256').update(data).digest('hex') !==
    'ba88943520c490690aeed785a0f5754c35248aa2e6e52bcca312c60e168decc9'
  )
    throw Error('ViGEmClient non vérifié');
  fs.writeFileSync(path.join(dir, 'source.tgz'), data);
  execFileSync('tar.exe', ['-xzf', 'source.tgz', 'package/include', 'package/native/x64'], { cwd: dir });
  fs.copyFileSync(
    path.join(dir, 'package/native/x64/ViGEmClient.dll'),
    path.join(cwd, 'native/ViGEmClient.dll'),
  );
};
