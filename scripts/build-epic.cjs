// Build an independent helper, never read an existing Legendary installation.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '..');
const temp = path.join(root, '.pad-build', 'epic');
const dest = path.join(root, 'native', 'epic-time');
const rev = '170964e75affc0c04be467ec2b12879376738ef5';
const source = 'https://codeload.github.com/Heroic-Games-Launcher/legendary/zip/' + rev;
fs.mkdirSync(temp, { recursive: true });
const run = (exe, args) => execFileSync(exe, args, { cwd: temp, stdio: 'inherit', windowsHide: true });
run('curl.exe', ['--fail', '--silent', '--show-error', '--retry', '3', '-L', source, '-o', 'legendary.zip']);
run('python', ['-m', 'venv', 'venv']);
const python = path.join(temp, 'venv', 'Scripts', 'python.exe');
run(python, ['-m', 'pip', 'install', '--disable-pip-version-check', 'pyinstaller>=6.15,<7', 'legendary.zip']);
run(python, [
  '-m',
  'PyInstaller',
  '--clean',
  '--noconfirm',
  '--onedir',
  '--noupx',
  '--copy-metadata',
  'legendary-gl',
  '--distpath',
  path.dirname(dest),
  path.join(root, 'scripts', 'epic-time.py'),
]);
for (const name of ['epic-time.py', 'build-epic.cjs'])
  fs.copyFileSync(path.join(__dirname, name), path.join(dest, name));
fs.copyFileSync(path.join(temp, 'legendary.zip'), path.join(dest, 'legendary-source.zip'));
run(python, [
  '-c',
  "import zipfile; z=zipfile.ZipFile('legendary.zip'); open('LICENSE.txt','wb').write(z.read(next(n for n in z.namelist() if n.endswith('/LICENSE'))))",
]);
fs.copyFileSync(path.join(temp, 'LICENSE.txt'), path.join(dest, 'LICENSE.txt'));
const result = execFileSync(path.join(dest, 'epic-time.exe'), [], {
  input: JSON.stringify({ action: 'login' }),
  encoding: 'utf8',
  timeout: 20000,
});
if (new URL(JSON.parse(result).url).origin !== 'https://www.epicgames.com')
  throw Error('Epic login URL invalid');
console.log('Epic login URL verified offline');
