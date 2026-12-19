// Vérifie que la détection des jeux tourne sans erreur (utilisé par GitHub Actions sur Windows)
const { detectAll } = require('../src/main/detect');

detectAll().then((games) => {
  console.log(`${games.length} jeu(x) détecté(s)`);
  for (const g of games) console.log(`- [${g.platform}] ${g.name}`);
});

if (process.platform === 'win32') {
  const { execFileSync } = require('node:child_process');
  execFileSync(process.execPath, ['--test', 'test/rocket.test.js'], { stdio: 'inherit' });
  const probe = require('node:path').resolve(__dirname, '../native/pad-check.exe');
  execFileSync(probe, ['--direct'], { timeout: 10000 });
  const visible = execFileSync(probe, ['--visible'], { timeout: 10000, encoding: 'utf8' }).trim();
  if (!/^\d+ \d+$/.test(visible)) throw Error('Invalid controller report');
  require('../src/main/windows-apps')
    .createApps(() => [])
    .list()
    .then((rows) => {
      console.log('Windows apps', rows.length, 'icons', rows.filter((r) => r.icon).length);
    });
}
