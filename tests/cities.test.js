import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { maps } from '../maps.js';
import { territoryOwners } from '../territories.js';
import { project, worldWidth, worldHeight } from '../scripts/projection.mjs';
import { cityKey, CityIndex, CitiesRound, projectCity, unproject, distanceMiles, formatMiles, formatClock,
  THRESHOLD_MILES, TIME_MODES, SCOPES, LOW_TIME_SECONDS, WORLD_WIDTH, WORLD_HEIGHT, miller, projectionFor } from '../cities.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const places = JSON.parse(read('assets/maps/cities.places.json'));
const manifest = JSON.parse(read('assets/maps/cities.manifest.json'));
const svg = read('assets/maps/cities.svg').toString();
const index = new CityIndex(places);
const city = name => index.cities.find(c => c.name === name);
const usPlaces = JSON.parse(read('assets/maps/cities-us.places.json'));
const usManifest = JSON.parse(read('assets/maps/cities-us.manifest.json'));
const usSvg = read('assets/maps/cities-us.svg').toString();
const usIndex = new CityIndex(usPlaces);
const usCity = (name, where) => usIndex.cities.find(c => c.name === name && (!where || c.where === where));

test('Cities is one map in Other with World and US variants and time modes instead of a microstate choice', () => {
  const map = maps.find(m => m.id === 'cities');
  assert.equal(map.name, 'Cities');
  assert.equal(map.mode, 'cities');
  assert.equal(map.category, 'other');
  assert.equal(map.microstates, false);
  assert.equal(map.countries, './assets/maps/cities.places.json');
  assert.deepEqual(SCOPES, ['world', 'us']);
  assert.deepEqual(Object.keys(map.variants), SCOPES);
  assert.equal(map.variants.us.svg, './assets/maps/cities-us.svg');
  // One download covers both variants.
  assert.deepEqual(map.extraFiles, ['./assets/maps/cities-us.svg', './assets/maps/cities-us.places.json', './assets/maps/cities-us.manifest.json']);
  assert.equal(LOW_TIME_SECONDS, 30);
  assert.match(map.credit, /GeoNames, CC BY 4\.0/);
  assert.deepEqual(TIME_MODES, { 2: 120, 5: 300, unlimited: 0 });
  assert.equal(THRESHOLD_MILES, 100);
});

test('the browser projection matches the generator projection exactly', () => {
  assert.equal(WORLD_WIDTH, worldWidth);
  assert.equal(WORLD_HEIGHT, worldHeight);
  for (let lon = -180; lon <= 180; lon += 7.5) for (let lat = -89; lat <= 89; lat += 4.25) {
    const [x, y] = projectCity(lon, lat), expected = project([lon, lat]);
    assert(Math.abs(x - expected[0]) < 1e-9 && Math.abs(y - expected[1]) < 1e-9);
    const [back, backLat] = unproject(x, y);
    assert(Math.abs(backLat - lat) < 1e-9 && Math.abs(((back - lon + 540) % 360) - 180) < 1e-9, `${lon},${lat}`);
  }
  // Neighboring wrapped worlds and the space past the poles fold back.
  assert.deepEqual(unproject(3600 + 1800, WORLD_HEIGHT / 2).map(n => +n.toFixed(9)), [0, 0]);
  assert(Math.abs(unproject(100, -500)[1] - 90) < 1e-4);
  assert.equal(miller.unproject(100, -1), null);
  assert.equal(projectionFor(manifest), miller);
});

test('names match regardless of case, accents, punctuation, spacing and abbreviations', () => {
  for (const [a, b] of [['São Paulo', 'SAO-PAULO'], ['Zürich', 'zurich'], ['Łódź', 'Lodz'], ['St. Louis', 'Saint Louis'],
    ['Xi’an', "xi'an"], ['Kuala Lumpur', 'kualalumpur'], ['Mt. Vernon', 'Mount Vernon']]) assert.equal(cityKey(a), cityKey(b));
  assert.notEqual(cityKey('Paris'), cityKey('Parish'));
  assert.equal(cityKey('  '), '');
});

test('distances are great-circle miles, including across the date line', () => {
  const london = city('London'), paris = city('Paris');
  assert(Math.abs(distanceMiles(london.lat, london.lon, paris.lat, paris.lon) - 213) < 5);
  assert(distanceMiles(0, 179.9, 0, -179.9) < 15);
  assert.equal(formatMiles(null), '—');
  assert.equal(formatMiles(4.26), '4.3 mi');
  assert.equal(formatMiles(1234.4), '1,234 mi');
  assert.equal(formatClock(119.2), '1:59');
});

test('the World roster is every sovereign capital plus the largest other cities, 15,000 in all, none in the US', () => {
  assert.equal(places.version, 1);
  assert.equal(places.cities.length, 15000);
  assert.equal(new Set(places.cities.map(c => c[0])).size, 15000);
  for (const [id, name, where, lat, lon, population, alternates] of places.cities) {
    assert(Number.isInteger(id) && name && where && Number.isFinite(population), name);
    assert(Math.abs(lat) <= 90 && Math.abs(lon) <= 180, name);
    assert(typeof alternates === 'string' && !alternates.includes(','), name);
  }
  for (const name of ['Tokyo', 'Oslo', 'Wellington', 'Reykjavík', 'Canberra', 'Ottawa', 'Nairobi', 'Lima', 'Vatican City',
    'Salzburg', 'Vaduz', 'Funafuti'])
    assert(city(name), `Missing ${name}`);
  // The US and Puerto Rico belong to the US variant; other territories (Guam) stay.
  assert(!places.cities.some(c => /(United States|Puerto Rico)$/.test(c[2])));
  // Dependency capitals are not included (Grytviken has a population of two).
  assert(!city('Grytviken') && !city('Adamstown'));
  const countries = new Map();
  for (const c of places.cities) { const country = c[2].split(', ').at(-1); countries.set(country, (countries.get(country) ?? 0) + 1); }
  assert(countries.size > 200);
  // Sorted by population; every non-capital is at least as large as the cutoff.
  assert(places.cities.every((c, i) => i === 0 || c[5] <= places.cities[i - 1][5]));
  assert(manifest.selection.cities.startsWith('200 sovereign capitals plus the 14800 most populous other places outside the US'));
  assert(!Object.keys(territoryOwners).some(code => manifest.selection.cities.includes(`${code} `)));
});

test('a typed name resolves to the matching city nearest the pin, alternate names included', () => {
  const near = (name, lon, lat) => index.match(name, lat, lon)?.city.name;
  assert.equal(near('paris', 2.4, 48.9), 'Paris');
  assert.equal(near('Bombay', 72.9, 19), 'Mumbai');
  assert.equal(near('Peking', 116, 40), 'Beijing');
  assert.equal(near('Kiev', 30.5, 50.4), 'Kyiv');
  assert.equal(near('Gotham', 0, 0), undefined);
  const nearUS = (name, lon, lat) => { const m = usIndex.match(name, lat, lon)?.city; return m && `${m.name}, ${m.where}`; };
  assert.equal(nearUS('new york', -74, 40.7), 'New York City, New York');
  assert.equal(nearUS('Springfield', -89.6, 39.8), 'Springfield, Illinois');
  assert.equal(nearUS('Springfield', -72.6, 42.1), 'Springfield, Massachusetts');
  assert.equal(nearUS('Paris', 2.35, 48.85), 'Paris, Texas');
});

test('rounds score hits within 100 miles, misses beyond, and ignore unknown names and repeats', () => {
  const round = new CitiesRound(index);
  const at = c => [c.lon, c.lat];
  const tokyo = city('Tokyo');
  const hit = round.guess('Tokyo', tokyo.lon + .5, tokyo.lat);
  assert.equal(hit.status, 'hit');
  assert(hit.distance > 20 && hit.distance < 40);
  assert.equal(round.guess('tokyo', ...at(tokyo)).status, 'duplicate');
  assert.equal(round.guess('Gotham', 0, 0).status, 'unknown');
  const miss = round.guess('Lisbon', -3.7, 40.4);
  assert.equal(miss.status, 'miss');
  assert(miss.distance > THRESHOLD_MILES);
  assert.equal(round.count, 1);
  assert.equal(round.misses, 1);
  assert(Math.abs(round.averageDistance - (hit.distance + miss.distance) / 2) < 1e-9);
  // One guess per city per round: a missed city cannot be retried.
  const retry = round.guess('Lisbon', ...at(city('Lisbon')));
  assert.equal(retry.status, 'duplicate');
  assert.equal(retry.found, false);
  assert.equal(round.count, 1);
  assert.equal(round.guesses.length, 2);
  assert.equal(new CitiesRound(index).averageDistance, null);
  // Score: (found − failed) × ((100 − average found distance) / 25).
  assert(Math.abs(round.foundDistance - hit.distance) < 1e-9);
  assert.equal(round.score, Math.round((1 - 1) * ((100 - hit.distance) / 25) * 10) / 10);
  assert.equal(new CitiesRound(index).score, 0);
});

test('the US roster is every place over 15,000 in the 50 states, DC (Washington only) and Puerto Rico', () => {
  assert.equal(usPlaces.version, 1);
  assert(usPlaces.cities.length > 3000 && usPlaces.cities.length < 3300);
  const where = new Set(usPlaces.cities.map(c => c[2]));
  assert.equal(where.size, 52);
  for (const name of ['Alaska', 'Hawaii', 'Puerto Rico', 'District of Columbia', 'Wyoming']) assert(where.has(name), name);
  assert.deepEqual(usPlaces.cities.filter(c => c[2] === 'District of Columbia').map(c => c[1]), ['Washington']);
  for (const [name, state] of [['Boston', 'Massachusetts'], ['Honolulu', 'Hawaii'], ['Anchorage', 'Alaska'], ['San Juan', 'Puerto Rico'], ['Seattle', 'Washington']])
    assert(usCity(name, state), `${name}, ${state}`);
  assert.equal(usManifest.stats.cities, usPlaces.cities.length);
});

test('US insets: each city projects into its own inset, and a tap there maps back to the same place', () => {
  const projection = projectionFor(usManifest);
  assert.equal(projection.wrapWidth, 0);
  const insets = Object.fromEntries(usManifest.insets.map(i => [i.id, i]));
  const inBox = ([x, y], [bx, by, bw, bh]) => x >= bx && x <= bx + bw && y >= by && y <= by + bh;
  const expected = where => ({ Alaska: 'AK', Hawaii: 'HI', 'Puerto Rico': 'PR' })[where] ?? 'L48';
  for (const c of usIndex.cities) {
    const point = projection.project(c.lon, c.lat);
    assert(inBox(point, insets[expected(c.where)].box), `${c.name}, ${c.where} outside its inset`);
    const [lon, lat] = projection.unproject(...point);
    assert(distanceMiles(lat, lon, c.lat, c.lon) < .01, `${c.name} round trip`);
  }
  // Inset tap areas never overlap each other, and the open sheet corners are not on the map.
  const small = usManifest.insets.filter(i => i.id !== 'L48').map(i => i.box);
  for (const [i, a] of small.entries()) for (const b of small.slice(i + 1))
    assert(a[0] + a[2] < b[0] || b[0] + b[2] < a[0] || a[1] + a[3] < b[1] || b[1] + b[3] < a[1]);
  assert.equal(projection.unproject(1190, 20), null);
  // A tap on the lower 48 in open water off Maine is still in the lower-48 frame.
  assert(projection.unproject(...projection.project(-67.5, 43.5)));
});

test('the US sheet: detailed land, sea coasts, lake and river shores, connected rivers, insets, no wrapping', () => {
  assert.match(usSvg, /viewBox="0 0 1200 760"/);
  assert(!usSvg.includes('data-wrap-width'));
  assert(!usSvg.includes('NaN') && !usSvg.includes('data-country'));
  for (const kind of ['cities-us-land', 'cities-shores', 'cities-coast', 'cities-borders', 'cities-rivers'])
    assert(new RegExp(`<path class="[^"]*\\b${kind}\\b[^"]*" aria-hidden="true" d="M`).test(usSvg), kind);
  assert.match(usManifest.selection.rivers, /Complete named Natural Earth courses/);
  assert(usManifest.stats.riverCourses >= 50);
  assert(usManifest.selection.riverNames.includes('Delaware'));
  assert(usManifest.selection.riverIds.includes(708), 'South Platte is retained with the Platte');
  // The land is TIGER states minus TIGER water, so the narrow harbors are open.
  const tiger = JSON.parse(read('assets/maps/sources/tiger-us.source.json'));
  for (const file of tiger.files) assert.equal(createHash('sha256').update(gunzipSync(read(file.file))).digest('hex'), file.sha256);
  assert(usManifest.sources.some(s => s.files?.[0]?.file === 'assets/maps/sources/tiger-us-states.geojson.gz'));
  assert.equal((usSvg.match(/class="cities-inset"/g) ?? []).length, 3);
  assert(!/\.cities-map\s+\./.test(usSvg));
});

test('the blank map wraps, has rivers and lakes, no quiz regions, and selectors that survive wrapping', () => {
  assert.match(svg, /viewBox="0 0 3600 [\d.]+"/);
  assert.match(svg, /data-wrap-width="3600"/);
  assert(!svg.includes('data-country'));
  assert(!svg.includes('NaN'));
  for (const kind of ['cities-land', 'cities-muted', 'cities-coast', 'cities-borders', 'cities-rivers', 'reference-lake']) assert(svg.includes(`class="${kind}`) || svg.includes(` ${kind}"`), kind);
  // US and Puerto Rico land is muted (two country fills), not left out.
  assert.equal((svg.match(/<g class="cities-muted"[^>]*>(.*?)<\/g>/s)[1].match(/<path /g) ?? []).length, 2);
  // <use> copies of the neighboring worlds do not match an outer ancestor.
  assert(!/\.cities-map\s+\./.test(svg));
  assert(manifest.stats.riverFeatures > 200 && manifest.stats.lakeFeatures > 100);
  assert(read('assets/maps/cities.thumbnail.svg').length < 700000);
});

test('GeoNames snapshots are pinned and attributed', () => {
  const source = JSON.parse(read('assets/maps/sources/geonames-cities.source.json'));
  assert.equal(source.license, 'CC BY 4.0');
  for (const file of source.files) assert.equal(createHash('sha256').update(gunzipSync(read(file.file))).digest('hex'), file.sha256);
  assert.equal(places.attribution, 'GeoNames · CC BY 4.0');
  assert.equal(usPlaces.attribution, 'GeoNames · CC BY 4.0');
});

test('the score rewards finds, cancels them with failed guesses, and scales slightly with precision', () => {
  const round = new CitiesRound(index);
  const pin = (name, miles) => { const c = city(name); return round.guess(name, c.lon + miles / (69.17 * Math.cos(c.lat * Math.PI / 180)), c.lat); };
  for (const name of ['Paris', 'Berlin', 'Madrid', 'Rome']) pin(name, 20);
  pin('Tokyo', 400);
  assert.equal(round.count, 4);
  assert.equal(round.misses, 1);
  assert(Math.abs(round.foundDistance - 20) < .2);
  // (4 − 1) × ((100 − 20) / 25) = 3 × 3.2 = 9.6
  assert.equal(round.score, 9.6);
  // More failed guesses than finds scores below zero.
  for (const name of ['Lima', 'Oslo', 'Cairo', 'Seoul']) pin(name, 500);
  assert(round.score < 0);
});
