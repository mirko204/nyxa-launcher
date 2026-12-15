// Vérifie que la détection des jeux tourne sans erreur (utilisé par GitHub Actions sur Windows)
const { detectAll } = require('../src/main/detect');

detectAll().then((games) => {
  console.log(`${games.length} jeu(x) détecté(s)`);
  for (const g of games) console.log(`- [${g.platform}] ${g.name}`);
});
