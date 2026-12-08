import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { maps } from '../maps.js';
import { usNycMaps } from '../us-nyc-maps.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const expected = { 'us-states': 50, 'nyc-manhattan': 64, 'nyc-brooklyn': 68, 'nyc-queens': 97 };
for (const map of usNycMaps) {
  const svg = read(`assets/maps/${map.id}.svg`);
  const roster = JSON.parse(read(`assets/maps/${map.id}.countries.json`));
  const manifest = JSON.parse(read(`assets/maps/${map.id}.manifest.json`));
  test(`${map.id}: correct roster, reproducible source, and unique menu option`, () => {
    assert.equal(roster.length, expected[map.id]);
    assert.equal(maps.filter(m => m.id === map.id).length, 1);
    assert.equal(map.microstates, false);
    assert(roster.every(r => r.microstate === false));
    const ids = [...svg.matchAll(/data-country="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(ids.sort(), roster.map(r => r.code).sort());
    assert.equal(new Set(ids).size, ids.length);
    assert(!svg.includes('data-wrap-width'));
    assert(!svg.includes('NaN'));
    assert(svg.includes('stroke:none!important'));
    for (const r of roster) {
      const region = manifest.regions[r.code];
      assert(region.playable && region.polygons > 0);
      assert(region.anchor.every(Number.isFinite));
      assert(region.focusBox.every(Number.isFinite));
    }
    const raw = gunzipSync(readFileSync(new URL('../' + manifest.source.file, import.meta.url)));
    assert.equal(createHash('sha256').update(raw).digest('hex'), manifest.source.sha256);
  });
  test(`${map.id}: every fill edge has exactly one matching border stroke`, () => {
    const edges = new Map();
    const add = (a, b, kind) => {
      if (a === b) return;
      const key = [a, b].sort().join(' ');
      if (!edges.has(key)) edges.set(key, [0, 0]);
      edges.get(key)[kind]++;
    };
    for (const m of svg.matchAll(/<path class="(region-fill|context-land|border-mesh)"[^>]* d="([^"]+)"/g)) {
      let start, prev;
      const kind = m[1] === 'border-mesh' ? 1 : 0;
      for (const c of m[2].matchAll(/([MLZ])([\d.,-]*)/g)) {
        if (c[1] === 'M') start = prev = c[2];
        else if (c[1] === 'L') { add(prev, c[2], kind); prev = c[2]; }
        else add(prev, start, kind);
      }
    }
    let shared = 0;
    for (const [key, [fills, borders]] of edges) {
      assert(fills === 1 || fills === 2, `Invalid adjacency at ${key}: ${fills}`);
      assert.equal(borders, 1, `Doubled/missing border at ${key}`);
      if (fills === 2) shared++;
    }
    assert(shared > 100, 'Neighbors must share geographic segments');
  });
}

test('NYC uses distinct colloquial neighborhoods and retains nonresidential context', () => {
  const manhattan = JSON.parse(read('assets/maps/nyc-manhattan.countries.json')).map(r => r.name);
  for (const name of ['SoHo', 'NoHo', 'Nolita', 'West Village', "Hell's Kitchen", 'Murray Hill', 'Marble Hill']) assert(manhattan.includes(name));
  assert(!manhattan.includes('Central Park'));
  for (const name of ['Astor Row Houses', "Striver's Row", 'Tudor City', 'Little Australia']) assert(!manhattan.includes(name));
  const brooklyn = JSON.parse(read('assets/maps/nyc-brooklyn.countries.json')).map(r => r.name);
  for (const name of ['Southside', 'Fulton Ferry', 'Bridge Plaza', 'Pacific Park', 'City Line', 'New Lots',
    'Remsen Village', 'White Sands', 'Sea Gate']) assert(!brooklyn.includes(name), name);
  for (const name of ['Williamsburg', 'East New York', 'Coney Island', 'Prospect Heights']) assert(brooklyn.includes(name), name);
  const queens = JSON.parse(read('assets/maps/nyc-queens.countries.json')).map(r => r.name);
  assert.equal(queens.filter(n => n === 'Warnerville').length, 1);
  assert(queens.includes('Jamaica Estates'));
  assert(!queens.includes('John F. Kennedy International Airport'));
});

test('NYC maps draw a thin, non-interactive subway overlay without station nodes', () => {
  for (const borough of ['manhattan', 'brooklyn', 'queens']) {
    const svg = read(`assets/maps/nyc-${borough}.svg`);
    const manifest = JSON.parse(read(`assets/maps/nyc-${borough}.manifest.json`));
    for (const source of Object.values(manifest.subway.sources)) {
      const raw = gunzipSync(readFileSync(new URL('../' + source.file, import.meta.url)));
      assert.equal(createHash('sha256').update(raw).digest('hex'), source.sha256);
    }
    // The overlay is drawn last and never intercepts neighborhood hit testing.
    assert.match(svg, /<g class="subway" aria-hidden="true" pointer-events="none">[\s\S]*<\/g>\n<\/svg>\n$/);
    assert(svg.includes('.transit-line{fill:none;stroke-width:1.1;'));
    const lines = [...svg.matchAll(/<path class="transit-line" data-services="([^"]+)" stroke="(#[0-9A-F]{6})"/g)];
    assert(lines.length >= 6, `${borough}: too few subway lines`);
    assert(!svg.includes('transit-station'));
  }
  const manhattan = read('assets/maps/nyc-manhattan.svg');
  assert(manhattan.includes('data-services="1 2 3" stroke="#EE352E"'));
  assert(manhattan.includes('data-services="4 5 5 Peak 6" stroke="#00933C"'));
  assert(manhattan.includes('data-services="A C E" stroke="#0039A6"'));
  assert(read('assets/maps/nyc-queens.svg').includes('data-services="7" stroke="#B933AD"'));
});
