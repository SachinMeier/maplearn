import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { maps } from '../maps.js';
import { atlasColors, atlasColorTables } from '../atlas-colors.js';
import { atlasColor } from '../atlas-style.js';
import { territoryOwners } from '../territories.js';
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the atlas uses exactly four distinct colors', () => {
  assert.equal(atlasColors.length, 4);
  assert.equal(new Set(atlasColors).size, 4);
});
for (const map of maps.filter(map => atlasColorTables[map.id])) {
  test(`${map.id}: every region has a fixed color, and every shared border separates different colors`, () => {
    const roster = JSON.parse(read(map.countries));
    const codes = new Set(roster.map(country => country.code));
    const playable = new Set(roster.filter(country => !country.microstate).map(country => country.code));
    for (const code of codes) assert(atlasColors.includes(atlasColor(code, map.id)), code);
    const borders = [...read(map.svg).matchAll(/<path class="border-mesh"[^>]*data-border-owners="([^"]+)"[^>]* d="([^"]+)"/g)];
    let checked = 0;
    for (const [, owners, geometry] of borders) {
      const pair = owners.split(' ');
      if (pair.length !== 2 || !geometry.includes('L')) continue;
      const [a, b] = pair;
      if (codes.has(a) && codes.has(b)) {
        assert.notEqual(atlasColor(a, map.id), atlasColor(b, map.id), `${a} borders ${b}`);
        checked++;
      }
      // Match the public no-microstates mode: an excluded dependency becomes
      // its parent's land only if the parent is present in this map's roster.
      const retained = pair.map(code => playable.has(code) ? code : playable.has(territoryOwners[code]) ? territoryOwners[code] : null);
      if (retained.every(Boolean) && retained[0] !== retained[1]) {
        assert.notEqual(atlasColor(retained[0], map.id), atlasColor(retained[1], map.id), `Retained ${a}/${b}: ${retained.join('/')}`);
      }
    }
    assert(checked > 0, 'At least one real shared border must be checked');
  });
}

test('country colors are identical on the world and every continental crop', () => {
  for (const map of maps.filter(map => map.category === 'continents')) {
    for (const { code } of JSON.parse(read(map.countries))) {
      assert.equal(atlasColor(code, map.id), atlasColor(code, 'world'), `${map.id}/${code}`);
    }
  }
});

test('an unmapped region fails explicitly instead of inventing a conflicting color', () => {
  assert.throws(() => atlasColor('missing-region'), /Missing atlas color/);
});
