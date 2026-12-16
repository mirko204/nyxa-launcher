const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { gameBackdrop, officialArt } = require('../src/main/art');

for (const [name, id, hash] of [
  ['Fortnite', 'epic:Fortnite', '900148e7bc401c173a0300e5e40f7981760669d7b956ae5ad8753bc17fdaea3a'],
  ['Rocket League®', 'epic:Sugar', 'eb238e6a50a1aa2805f15ee93f655e5fc13bfc16871d65e4e30b6209c7e378e9'],
]) {
  test(name + ' uses the verified Epic image over an obsolete cache with no second title', () => {
    const game = { name, id, art: { hero: 'old.jpg' } };
    const view = gameBackdrop(game, {});
    assert.equal(view.hero, officialArt(name).hero[0]);
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(view.hero)).digest('hex'), hash);
    assert.equal(view.hasTitle, true);
    assert.equal(view.frame, 'fill');
    const custom = gameBackdrop(game, {hero:'custom.jpg',frame:'fit'});
    assert.equal(custom.hero,'custom.jpg');
    assert.equal(custom.frame,'fit');
    assert.equal(custom.hasTitle,false);
    assert.equal(gameBackdrop(game,{logo:'custom.png'}).hasTitle,false);
    assert.equal(gameBackdrop({ ...game, name:'Rocket League Sideswipe' }, {}).hero, 'old.jpg');
  });
}
test('Steam banners fill the frame without placing faces under the left controls', () => {
  for (const id of [1172470,1938090]) {
    const view = gameBackdrop({name:'Steam',steamAppId:id,art:{hero:'steam.jpg'}},{});
    assert.equal(view.hero,'steam.jpg');
    assert.equal(view.frame,'fill');
    assert.ok(view.x < 45 && view.x > 0);
  }
});
