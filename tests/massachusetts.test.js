import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { maps } from '../maps.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const svg = read('assets/maps/massachusetts-towns.svg');
const manifest = JSON.parse(read('assets/maps/massachusetts-towns.manifest.json'));
const roster = JSON.parse(read('assets/maps/massachusetts-towns.countries.json'));

test('Massachusetts includes the requested towns and one circle per playable municipality', () => {
  const map = maps.filter(m => m.id === 'massachusetts-towns');
  assert.equal(map.length, 1);
  assert.equal(map[0].microstates, false);
  assert.equal(roster.length, 64);
  for (const name of ['Milton', 'Braintree', 'Norfolk', 'Wellesley', 'Lexington', 'Concord', 'Hull']) {
    assert(roster.some(t => t.name === name), `Missing ${name}`);
  }
  assert.deepEqual([...svg.matchAll(/data-country="([^"]+)"/g)].map(m => m[1]).sort(), roster.map(t => t.code).sort());
  assert.equal([...svg.matchAll(/<circle class="hit-area"/g)].length, 64);
  assert(roster.every(t => !t.microstate));
  assert(!/<text\b|NaN|data-wrap-width/.test(svg));
  assert(svg.includes('stroke-dasharray:3 3'));
});

test('town circles have a uniform radius and remain centered on their source locations', () => {
  const towns = Object.values(manifest.regions);
  const [west, , , north] = manifest.geographicBounds;
  for (const a of towns) {
    const [lon, lat] = a.coordinates;
    assert(lon >= -73.51 && lon <= -69.9 && lat >= 41.2 && lat <= 42.9);
    const expected = [(lon - west) * Math.cos(42.2 * Math.PI / 180) * 470, (north - lat) * 470];
    assert(Math.hypot(a.anchor[0] - expected[0], a.anchor[1] - expected[1]) < .001);
    assert.equal(a.radius, 12);
    assert(a.focusBox.every(Number.isFinite));
  }
  assert(manifest.regions['MA-CONCORD'].coordinates[1] < 42.5, 'Concord must be in MA, not NH');
});

test('archived geographic sources match checksums', () => {
  for (const s of Object.values(manifest.sources)) {
    const raw = gunzipSync(readFileSync(new URL('../' + s.file, import.meta.url)));
    assert.equal(createHash('sha256').update(raw).digest('hex'), s.sha256);
  }
});

test('MBTA subway and purple commuter rail draw thin lines and station nodes without blocking towns', () => {
  const svg = readFileSync(new URL('../assets/maps/massachusetts-towns.svg', import.meta.url), 'utf8');
  const manifest = JSON.parse(readFileSync(new URL('../assets/maps/massachusetts-towns.manifest.json', import.meta.url), 'utf8'));
  for (const key of ['rapidTransitLines', 'rapidTransitStops', 'commuterRailLines', 'commuterRailStations']) {
    const source = manifest.sources[key];
    const raw = gunzipSync(readFileSync(new URL('../' + source.file, import.meta.url)));
    assert.equal(createHash('sha256').update(raw).digest('hex'), source.sha256);
  }
  // Drawn last, above even solved (opaque) town circles, and never hit-testable.
  assert.match(svg, /<g class="transit" aria-hidden="true" pointer-events="none">[\s\S]*<\/g>\n<\/svg>\n$/);
  const lines = Object.fromEntries([...svg.matchAll(/<path class="transit-line" data-line="([^"]+)" stroke="(#[0-9A-F]{6})" d="M/g)].map(m => [m[1], m[2]]));
  assert.deepEqual(lines, { 'Commuter Rail': '#80276C', 'Green Line': '#00843D', 'Orange Line': '#ED8B00', 'Blue Line': '#003DA5', 'Red Line': '#DA291C' });
  assert(svg.includes('.transit-station-outer{stroke:#2b2b2b;stroke-width:4.4}'));
  const nodes = svg.match(/<path class="transit-station transit-station-inner" d="([^"]+)"/)[1].match(/h0/g).length;
  assert.equal(nodes, manifest.transit.stations.subway + manifest.transit.stations.commuterRail);
  assert(manifest.transit.stations.subway > 100 && manifest.transit.stations.commuterRail > 120);
  // Station nodes stay hidden until the camera is zoomed in to the detail scale.
  assert.equal(svg.match(/data-detail-scale="([\d.]+)"/)[1], String(manifest.transit.stations.minScreenScale));
  assert(svg.includes('.massachusetts-map .transit-station{opacity:0;'));
  assert(svg.includes('.massachusetts-map.show-detail .transit-station{opacity:1}'));
  const viewport = readFileSync(new URL('../viewport.js', import.meta.url), 'utf8');
  assert.match(viewport, /classList\.toggle\('show-detail', camera\.scale >= detailScale\)/);
});

test('whole towns keep their overview screen size when zooming in, with a usable minimum', async () => {
  const { townScale, MIN_TOWN_SCREEN_RADIUS } = await import('../town-labels.js');
  // Desktop overview: 12-unit circles at .85 px/unit (10.2 px) grow only to the minimum.
  assert.equal(townScale(.85, .85, 12), 1);
  assert.equal(+(townScale(.85 * 8, .85, 12) * 12 * .85 * 8).toFixed(6), MIN_TOWN_SCREEN_RADIUS);
  // Large overview circles never grow on screen; they shrink relative to the map.
  assert.equal(+(townScale(4, 2, 12) * 12 * 4).toFixed(6), 24);
  // Phone overview (3.3 px) scales normally until reaching the tap minimum.
  assert.equal(townScale(.278 * 2, .278, 12), 1);
  assert(townScale(.278 * 10, .278, 12) < 1);
  assert.equal(townScale(1, 1, 12), 1);
});

test('target circles are see-through on every map, even when solved', () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert(css.includes('.map-surface svg .hit-area { fill-opacity: .22; }'));
  assert(css.includes('.map-surface svg .solved .hit-area, .map-surface svg .revealed .hit-area { fill-opacity: .45; }'));
});

test('rivers are continuous, reach the coast, and continue into neighboring states', () => {
  const svg = readFileSync(new URL('../assets/maps/massachusetts-towns.svg', import.meta.url), 'utf8');
  const manifest = JSON.parse(readFileSync(new URL('../assets/maps/massachusetts-towns.manifest.json', import.meta.url), 'utf8'));
  const raw = gunzipSync(readFileSync(new URL('../' + manifest.sources.rivers.file, import.meta.url)));
  assert.equal(createHash('sha256').update(raw).digest('hex'), manifest.sources.rivers.sha256);
  // Local equirectangular projection used by the generator.
  const y = lat => (43.04 - lat) * 470;
  for (const name of manifest.referenceRivers) {
    const d = svg.match(new RegExp(`data-river="${name}"><path class="reference-river" d="([^"]+)"`))[1];
    const parent = new Map(), find = a => { while (parent.has(a) && parent.get(a) !== a) a = parent.get(a); return a; };
    const subpaths = d.split('M').filter(Boolean).map(part => part.split('L'));
    for (const points of subpaths) parent.set(find(points[0]), find(points.at(-1)));
    const roots = new Set(subpaths.flatMap(points => [find(points[0]), find(points.at(-1))]));
    assert.equal(roots.size, 1, `${name} is one connected line`);
    const ys = subpaths.flat().map(p => +p.split(',')[1]);
    if (name === 'Connecticut River') {
      assert(Math.max(...ys) > y(41.3), 'Connecticut reaches Long Island Sound');
      assert(Math.min(...ys) < y(43), 'Connecticut continues north into Vermont/New Hampshire');
    }
    if (name === 'Housatonic River') assert(Math.max(...ys) > y(41.2), 'Housatonic continues through Connecticut');
    if (name === 'Merrimack River') assert(Math.min(...ys) < y(43), 'Merrimack continues north into New Hampshire');
  }
  assert(manifest.riverMouths['Charles River'].extendedToCoastline > 0, 'Charles meets the generalized harbor coastline');
});
