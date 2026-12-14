// Offline generation for the Cities map, in two variants: World (every country
// but the United States) and US (the 50 states, Washington DC and Puerto Rico).
// Each is a blank map (land, coasts, faint borders, major lakes and rivers)
// plus a compact GeoNames city roster.
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { project, worldWidth, worldHeight } from './projection.mjs';
import { readReferenceSource, riverLines, referenceStyle } from './reference-water.mjs';
import { simplifyPath } from './generate-thumbnails.mjs';
import { topology } from 'topojson-server';
import { mesh, feature } from 'topojson-client';
import clipping from 'polygon-clipping';
import { cityKey, albers } from '../cities.js';
import { landLineClipper } from './reference-water.mjs';
import { territoryOwners } from '../territories.js';

const root = new URL('../', import.meta.url);
const id = 'cities';
const rosterSize = 15000;
// The US variant's countries; the World variant excludes them. Other US
// territories (Guam, the Virgin Islands, ...) stay in the World variant.
const usCountries = new Set(['US', 'PR']);
const round = n => +n.toFixed(3);
const escape = s => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

// Land, coastlines and borders reuse the World map's exact projected geometry.
// In the World variant, US and Puerto Rico land is muted: no city there counts.
const world = await readFile(new URL('assets/maps/world.svg', root), 'utf8');
const owned = [...world.matchAll(/<g data-country="([A-Z]{2})"[^>]*>(?:(?!<\/g>).)*?<path class="region-fill" d="([^"]+)"/gs)];
assert(owned.some(m => m[1] === 'US') && owned.some(m => m[1] === 'PR'), 'World map is missing the US or Puerto Rico');
const land = [...owned.filter(m => !usCountries.has(m[1])).map(m => m[2]),
  ...[...world.matchAll(/<path class="context-land"[^>]* d="([^"]+)"/g)].map(m => m[1])];
const mutedLand = owned.filter(m => usCountries.has(m[1])).map(m => m[2]);
const meshes = [...world.matchAll(/<path class="border-mesh" data-border-owners="([^"]+)" d="([^"]+)"/g)];
const coast = meshes.filter(m => !m[1].includes(' ')).map(m => m[2]).join('');
const borders = meshes.filter(m => m[1].includes(' ')).map(m => m[2]).join('');
assert(land.length > 200 && coast && borders, 'World geometry missing: run npm run maps:generate first');

// Each layer is split into a grid of tiles, each tile one path of whole pieces
// (subpaths of a line layer, or polygons with their holes). One giant path is
// redrawn whole on every frame of a pan; tiles let the browser skip and cache.
const tiles = (cls, pieces, [width, height], columns = 24) => {
  const rows = Math.max(1, Math.round(columns * height / width)), groups = new Map();
  for (const piece of pieces) {
    const [x, y] = piece.slice(1).split(/[lLzZM]/)[0].split(',').map(Number);
    const key = `${Math.max(0, Math.min(columns - 1, Math.floor(x / width * columns)))},${Math.max(0, Math.min(rows - 1, Math.floor(y / height * rows)))}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(piece);
  }
  return [...groups.values()].map(group => `<path class="${cls}" aria-hidden="true" d="${group.join('')}"/>`).join('');
};
const subpaths = d => d.match(/M[^M]+/g) ?? [];
// A line that crosses the antimeridian would otherwise streak across the map.
const lineWithSeams = points => {
  let d = '', previous;
  for (const p of points.map(project).map(p => p.map(round))) {
    d += (!previous || Math.abs(p[0] - previous[0]) > worldWidth / 2 ? 'M' : 'L') + p.join(',');
    previous = p;
  }
  return d;
};
const ring = points => 'M' + points.map(project).map(p => p.map(round).join(',')).join('L') + 'Z';
const rivers = await readReferenceSource('assets/maps/sources/ne_10m_rivers_lake_centerlines.v5.1.2.geojson.gz', 'bb854a900ecbd3b408df46d5e16e3e0f974ba55993f9d8b5c26e855273c0905a');
const lakes = await readReferenceSource('assets/maps/sources/ne_10m_lakes.v5.1.2.geojson.gz', '2d036f53dedec578001c5c30c2959ee7d4eebc1306900fa4367c49929ec8f2d9');
// Natural Earth scale ranks: rank ≤ 5 is the major-river network shown at
// small scales (Nile, Amazon, Yangtze down to rivers such as the Rhône).
const majorRivers = rivers.features.filter(f => f.properties.scalerank <= 5);
const majorLakes = lakes.features.filter(f => f.properties.scalerank <= 4);
const riverPath = majorRivers.flatMap(riverLines).map(lineWithSeams).join('');
const lakePolygons = majorLakes.flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
  .map(p => p.map(ring).join(''));
const lakePath = lakePolygons.join('');

// GeoNames: cities over 15,000 people, plus every national and regional capital.
const sourceInfo = JSON.parse(await readFile(new URL('assets/maps/sources/geonames-cities.source.json', root), 'utf8'));
const readText = async ({ file, sha256 }) => {
  const raw = gunzipSync(await readFile(new URL(file, root)));
  assert.equal(createHash('sha256').update(raw).digest('hex'), sha256, `Unexpected snapshot: ${file}`);
  return raw.toString('utf8');
};
const [cityText, admin1Text] = await Promise.all(sourceInfo.files.map(readText));
const admin1 = new Map(admin1Text.trim().split('\n').map(line => line.split('\t')).map(([code, name]) => [code, name]));
const countries = new Map(JSON.parse(await readFile(new URL('data/countries.json', root), 'utf8')).map(c => [c.code, c.name]));
// Districts of larger cities (PPLX) and abandoned, destroyed or historical
// places are not cities a player should be able to name.
const excluded = new Set(['PPLX', 'PPLW', 'PPLQ', 'PPLH', 'PPLCH']);
// Keep alternate names a player could type: Latin script, properly
// capitalized, and not airport or postal codes. GeoNames also lists lowercase
// machine transliterations ("an dao er cheng") and names in other scripts.
const typeable = name => /^[\p{Script=Latin}0-9 .,'’()-]+$/u.test(name) && /^\p{Lu}/u.test(name) &&
  !/^[A-Z]{2,4}$/.test(name) && /\p{L}{2}/u.test(name);
const rows = cityText.trim().split('\n').map(line => line.split('\t')).filter(r => !excluded.has(r[7]));
const everyCity = rows.map(([geonameid, name, ascii, alternates, lat, lon, , code, country, , a1, , , , population]) => {
  assert(countries.has(country), `Unknown country ${country} for ${name}`);
  const keys = new Set([cityKey(name)]);
  const names = [];
  for (const alternate of [ascii, ...alternates.split(',')]) {
    if (!alternate || !typeable(alternate)) continue;
    const key = cityKey(alternate);
    if (!key || keys.has(key)) continue;
    keys.add(key); names.push(alternate);
  }
  return { id: Number(geonameid), name, names, country, region: admin1.get(`${country}.${a1}`) ?? '',
    lat: Number(lat), lon: Number(lon), population: Number(population), capital: code === 'PPLC' };
}).sort((a, b) => b.population - a.population || a.id - b.id);
// World roster: every sovereign capital outside the US (however small, such as
// Vaduz or Funafuti), then the most populous other non-US cities.
// Dependencies' capitals are skipped.
const worldCities = everyCity.filter(c => !usCountries.has(c.country));
const capitals = worldCities.filter(c => c.capital && !territoryOwners[c.country]);
const capitalIds = new Set(capitals.map(c => c.id));
const largest = worldCities.filter(c => !capitalIds.has(c.id)).slice(0, rosterSize - capitals.length);
const cities = [...capitals, ...largest].sort((a, b) => b.population - a.population || a.id - b.id);
assert.equal(cities.length, rosterSize);
// US roster: every GeoNames place over 15,000 in the states and Puerto Rico.
// GeoNames also lists twenty Washington DC neighborhoods; DC is Washington.
const usCities = everyCity.filter(c => usCountries.has(c.country) && (c.region !== 'District of Columbia' || c.capital));
assert(usCities.some(c => c.name === 'Washington') && usCities.some(c => c.name === 'San Juan'));
// Say which Springfield: add the region when a name repeats within a country.
const perCountry = new Map();
for (const c of everyCity) perCountry.set(`${c.country} ${cityKey(c.name)}`, (perCountry.get(`${c.country} ${cityKey(c.name)}`) ?? 0) + 1);
const placesFile = (list, where) => ({
  version: 1,
  attribution: 'GeoNames · CC BY 4.0',
  fields: ['id', 'name', 'where', 'lat', 'lon', 'population', 'alternates'],
  cities: list.map(c => [c.id, c.name, where(c), +c.lat.toFixed(4), +c.lon.toFixed(4), c.population, c.names.join('|')]),
});
const places = placesFile(cities, c =>
  [perCountry.get(`${c.country} ${cityKey(c.name)}`) > 1 && c.region, countries.get(c.country)].filter(Boolean).join(', '));
// Within the US game the state is the useful detail: "Springfield, Illinois".
const usPlaces = placesFile(usCities, c => c.country === 'PR' ? 'Puerto Rico' : c.region);

// No .cities-map ancestor in these selectors: the wrapped neighboring worlds
// are <use> copies, and their shadow trees do not match outer ancestors.
const style = `<style>.cities-map{background:#b5d7e3}.cities-land{fill:#e1d2b1;stroke:none;fill-rule:evenodd;pointer-events:none}.cities-coast{fill:none;stroke:#151a1b;stroke-width:.7;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}.cities-muted{fill:#c8c4b6;stroke:none;fill-rule:evenodd;pointer-events:none}.cities-borders{fill:none;stroke:#8b8272;stroke-width:.5;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}.cities-rivers{stroke-width:1}</style>`;
const description = 'Blank world map for placing cities outside the United States (muted). Land, coastlines and borders: Natural Earth 1:10m map units, public domain. Major rivers (scale rank 5 or lower) and lakes (scale rank 4 or lower): Natural Earth, public domain. City answers: GeoNames, CC BY 4.0.';
const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${worldWidth} ${worldHeight}" class="geographic-map cities-map" data-wrap-width="${worldWidth}" data-projection="Miller cylindrical" aria-label="Blank world map">`,
  `<title>Cities</title><desc>${escape(description)}</desc>`, style, referenceStyle,
  `<g class="cities-land" aria-hidden="true">${land.map(d => `<path d="${d}"/>`).join('')}</g>`,
  `<g class="cities-muted" aria-hidden="true">${mutedLand.map(d => `<path d="${d}"/>`).join('')}</g>`,
  tiles('reference-lake', lakePolygons, [worldWidth, worldHeight]),
  tiles('cities-borders', subpaths(borders), [worldWidth, worldHeight]),
  tiles('cities-coast', subpaths(coast), [worldWidth, worldHeight]),
  tiles('reference-river cities-rivers', subpaths(riverPath), [worldWidth, worldHeight]),
  '</svg>\n',
].join('\n');

// Menu artwork: simplified outlines, rivers and the largest cities as dots.
const tolerance = worldWidth / 1200;
const dots = [...cities, ...usCities].sort((a, b) => b.population - a.population).filter(c => c.population > 5e6).slice(0, 60).map(c => project([c.lon, c.lat]).map(round));
const thumbnail = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${worldWidth} ${worldHeight}"><title>Cities</title><rect width="${worldWidth}" height="${worldHeight}" fill="#b5d7e3"/><path fill="#e1d2b1" fill-rule="evenodd" d="${[...land, ...mutedLand].map(d => simplifyPath(d, tolerance)).join('')}"/><path fill="none" stroke="#70afca" stroke-width=".8" vector-effect="non-scaling-stroke" d="${simplifyPath(riverPath, tolerance)}"/><path fill="none" stroke="#172126" stroke-width=".8" vector-effect="non-scaling-stroke" stroke-linejoin="round" d="${simplifyPath(coast, tolerance)}"/><g fill="#c0392b" stroke="#fff" stroke-width="6">${dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="22"/>`).join('')}</g></svg>\n`;

const manifest = {
  id, title: 'Cities', projection: 'Miller cylindrical', viewBox: [0, 0, worldWidth, worldHeight], wrapWidth: worldWidth,
  sources: [{ file: 'assets/maps/world.svg', note: 'Land, coastline and border geometry from the World map (Natural Earth, public domain).' },
    rivers.source, lakes.source, sourceInfo],
  selection: { rivers: 'Natural Earth scale rank ≤ 5', lakes: 'Natural Earth scale rank ≤ 4',
    cities: `${capitals.length} sovereign capitals plus the ${largest.length} most populous other places outside the US and Puerto Rico in GeoNames cities15000 (smallest: ${largest.at(-1).name}, ${largest.at(-1).population.toLocaleString('en-US')}), excluding feature codes ${[...excluded].join(', ')}` },
  stats: { cities: cities.length, alternates: cities.reduce((n, c) => n + c.names.length, 0),
    riverFeatures: majorRivers.length, lakeFeatures: majorLakes.length, svgBytes: Buffer.byteLength(svg) },
  regions: {},
};
const placesJson = JSON.stringify(places);
await writeFile(new URL(`assets/maps/${id}.svg`, root), svg);
await writeFile(new URL(`assets/maps/${id}.thumbnail.svg`, root), thumbnail);
await writeFile(new URL(`assets/maps/${id}.places.json`, root), placesJson + '\n');
await writeFile(new URL(`assets/maps/${id}.manifest.json`, root), JSON.stringify(manifest, null, 2) + '\n');
console.log(id, { ...manifest.stats, placesBytes: Buffer.byteLength(placesJson), thumbnailBytes: Buffer.byteLength(thumbnail) });

// US variant: Albers equal-area like the U.S. States map, with Alaska, Hawaii
// and Puerto Rico insets. Each inset is fitted to its own land, and its
// parameters go in the manifest so the game can turn a tap back into degrees.
const usId = 'cities-us';
const polygonsOf = g => g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
const simplifyRing = (ring, tolerance) => {
  const keep = new Uint8Array(ring.length); keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let far = -1, max = tolerance * tolerance;
    const [ax, ay] = ring[a], [bx, by] = ring[b], dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const t = length ? Math.max(0, Math.min(1, ((ring[i][0] - ax) * dx + (ring[i][1] - ay) * dy) / length)) : 0;
      const d = (ring[i][0] - ax - t * dx) ** 2 + (ring[i][1] - ay - t * dy) ** 2;
      if (d > max) { max = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return ring.filter((_, i) => keep[i]);
};
const ringArea = ring => Math.abs(ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const bboxOf = polygons => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of polygons) for (const [x, y] of p[0]) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  return b;
};
const overlaps = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

// US land: detailed TIGER state boundaries minus TIGER water. Legal state
// boundaries run out into coastal water, the Great Lakes and wide rivers, so
// subtracting every bay, sound, ocean, large lake, reservoir and wide river
// leaves the true shoreline: Manhattan is an island, the Delaware, Potomac and
// Hudson are open water to the sea, and so is the Sacramento–San Joaquin Delta.
const tigerInfo = JSON.parse(await readFile(new URL('assets/maps/sources/tiger-us.source.json', root), 'utf8'));
const readGeoJSON = async ({ file, sha256 }) => {
  const raw = gunzipSync(await readFile(new URL(file, root)));
  assert.equal(createHash('sha256').update(raw).digest('hex'), sha256, `Unexpected snapshot: ${file}`);
  return JSON.parse(raw).features;
};
const [tigerStates, ...tigerWater] = await Promise.all(tigerInfo.files.map(readGeoJSON));
// New York Harbor also uses a finer extract (channels from 0.02 km², such as
// the Harlem River). TIGER splits rivers along county lines; merge pieces
// before simplifying so no hairline of land is left between them.
const harborSource = JSON.parse(await readFile(new URL('assets/maps/sources/tiger-nyc-harbor-water.source.json', root), 'utf8'));
const harborWater = clipping.union(...(await readGeoJSON(harborSource)).map(f => polygonsOf(f.geometry)))
  .map(p => p.map(r => simplifyRing(r, .0002)).filter(r => r.length >= 4 && ringArea(r) > 2e-7)).filter(p => p.length);
// Carve in three stages: the sea (ocean, bays, sounds; New York Harbor's
// finer channels count as sea), then lakes and reservoirs, then wide rivers.
// Each stage is kept: river lines run over "land without sea and lakes", so a
// river stays continuous through its own carved channel; sea coasts are drawn
// dark and lake and river shores light.
const waterOf = polygons => polygons.map(p => ({ p, b: bboxOf([p]) }));
const [seaWater, lakeWater, riverWater] = [
  waterOf([...tigerWater[0].flatMap(f => polygonsOf(f.geometry)), ...harborWater]),
  waterOf(tigerWater[1].flatMap(f => polygonsOf(f.geometry))),
  waterOf(tigerWater[2].flatMap(f => polygonsOf(f.geometry))),
];
const perimeter = ring => ring.reduce((sum, p, i) => i ? sum + Math.hypot(p[0] - ring[i - 1][0], p[1] - ring[i - 1][1]) : 0, 0);
const carve = (land, water, coarse) => {
  const simplify = polygons => coarse ? polygons.map(p => p.map(r => simplifyRing(r, coarse)).filter(r => r.length >= 4)).filter(p => p.length) : polygons;
  const box = bboxOf(land);
  const cuts = water.filter(w => overlaps(w.b, box)).map(w => simplify([w.p])).filter(c => c.length);
  // Alaska is carved in batches: one call overflows the clipping queue.
  const batch = coarse ? 150 : cuts.length || 1;
  for (let i = 0; i < cuts.length; i += batch) land = clipping.difference(land, ...cuts.slice(i, i + batch));
  // Drop specks and slivers left between neighboring water polygons (TIGER
  // splits water along county lines): under 0.002 km², or under ~40 m wide.
  return land.filter(p => ringArea(p[0]) > 2e-7 && 2 * ringArea(p[0]) / perimeter(p[0]) > .0004);
};
// Neighboring water polygons, each generalized on its own, leave thin spikes of
// "land" along county and state lines out into the water. Remove any spike
// narrower than about 60 m: a vertex whose neighbors nearly meet, and which
// sticks out well beyond them, is dropped until none is left.
const despike = polygons => polygons.map(p => p.map(ring => {
  let points = ring.slice(0, -1), changed = true;
  while (changed && points.length > 3) {
    changed = false;
    for (let i = 0; i < points.length && points.length > 3; i++) {
      const a = points[(i + points.length - 1) % points.length], b = points[i], c = points[(i + 1) % points.length];
      const gap = Math.hypot(a[0] - c[0], a[1] - c[1]);
      if (gap < .0006 && Math.hypot(b[0] - a[0], b[1] - a[1]) > 1.5 * gap) { points.splice(i, 1); changed = true; i--; }
    }
  }
  return [...points, points[0]];
}).filter(r => r.length >= 4)).filter(p => p.length && ringArea(p[0]) > 2e-7);
const stages = tigerStates.map(f => {
  const code = f.properties.STUSAB;
  // Alaska's coast is too intricate to carve at full detail (and its inset is
  // small): simplify it and its water to about 200 m.
  const coarse = code === 'AK' ? .002 : 0;
  const start = coarse ? polygonsOf(f.geometry).map(p => p.map(r => simplifyRing(r, coarse)).filter(r => r.length >= 4)).filter(p => p.length) : polygonsOf(f.geometry);
  const withoutSea = carve(start, seaWater, coarse);
  const withoutLakes = carve(withoutSea, lakeWater, coarse);
  const land = despike(carve(withoutLakes, riverWater, coarse));
  const feature = coordinates => ({ type: 'Feature', properties: { STUSAB: code, NAME: f.properties.NAME }, geometry: { type: 'MultiPolygon', coordinates } });
  return { land: feature(land), riverBed: feature(withoutLakes), seaLand: feature(withoutSea) };
});
const states = stages.map(stage => stage.land);
const riverBeds = new Map(stages.map(stage => [stage.riverBed.properties.STUSAB, stage.riverBed]));
const seaLands = new Map(stages.map(stage => [stage.seaLand.properties.STUSAB, stage.seaLand]));
assert.equal(states.length, 52, '50 states, DC and Puerto Rico');
const statesSource = tigerInfo;
const usViewBox = [0, 0, 1200, 760];
const insetDefinitions = [
  // Alaska's Aleutians cross the antimeridian.
  { id: 'AK', codes: ['AK'], center: -154, parallels: [55, 65], frame: [15, 535, 240, 175], regions: [[-180, 50, -129, 72], [170, 50, 180, 72]] },
  // The main islands; the census Hawaii also has the remote Northwestern Islands.
  { id: 'HI', codes: ['HI'], center: -157, parallels: [8, 18], frame: [290, 590, 175, 115], regions: [[-160.6, 18.5, -154.5, 22.5]] },
  { id: 'PR', codes: ['PR'], center: -66.5, parallels: [17, 19], frame: [1035, 655, 145, 85], regions: [[-68, 17.5, -65, 18.7]] },
  { id: 'L48', codes: null, center: -96, parallels: [29.5, 45.5], frame: [20, 20, 1160, 650], regions: [] },
];
// Hawaii's inset shows the main islands only.
const definitionFilter = (definition, f) => definition.id !== 'HI' ? f : { ...f, geometry: { type: 'MultiPolygon',
  coordinates: polygonsOf(f.geometry).filter(p => p[0].every(([lon, lat]) => lon > -160.6 && lat > 18.5)) } };
const insets = insetDefinitions.map(definition => {
  const features = states.filter(f => definition.codes ? definition.codes.includes(f.properties.STUSAB)
    : !['AK', 'HI', 'PR'].includes(f.properties.STUSAB)).map(f => definitionFilter(definition, f));
  const projection = albers(definition.center, definition.parallels);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of features) for (const p of polygonsOf(f.geometry)) for (const q of p[0]) {
    const [x, y] = projection.forward(q); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const [fx, fy, fw, fh] = definition.frame;
  const scale = Math.min(fw / (x1 - x0), fh / (y1 - y0));
  const origin = [fx + (fw - (x1 - x0) * scale) / 2 - x0 * scale, fy + (fh - (y1 - y0) * scale) / 2 - y0 * scale];
  // Taps count within the inset's land, plus a margin of coastal water.
  const margin = definition.codes ? 12 : 30;
  const box = [origin[0] + x0 * scale - margin, origin[1] + y0 * scale - margin, (x1 - x0) * scale + 2 * margin, (y1 - y0) * scale + 2 * margin].map(round);
  return { ...definition, features, projection, scale, origin, box };
});
const toSheet = (inset, p) => { const [x, y] = inset.projection.forward(p); return [round(inset.origin[0] + x * inset.scale), round(inset.origin[1] + y * inset.scale)]; };
const inBox = ([x, y], [bx, by, bw, bh]) => x >= bx && x <= bx + bw && y >= by && y <= by + bh;
const inRegion = (inset, [lon, lat]) => inset.codes ? inset.regions.some(([w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n)
  : lon > -126 && lon < -66 && lat > 24 && lat < 50;
const landTester = polygons => {
  const bands = new Map(), size = 4, band = y => Math.floor(y / size);
  for (const ring of polygons.flat()) for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    for (let row = band(Math.min(a[1], b[1])); row <= band(Math.max(a[1], b[1])); row++) {
      if (!bands.has(row)) bands.set(row, []);
      bands.get(row).push([a, b]);
    }
  }
  return ([x, y]) => {
    let odd = false;
    for (const [a, b] of bands.get(band(y)) ?? []) if ((a[1] > y) !== (b[1] > y) && x < a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) odd = !odd;
    return odd;
  };
};
// Simplify on the sheet, arc by arc, so neighboring states and both banks of
// a shared shoreline stay identical. About 50 m on the lower 48.
const sheetTolerance = .012;
const usTopology = topology({ states: { type: 'FeatureCollection', features: insets.flatMap(inset => inset.features.map(f => ({ type: 'Feature',
  properties: { code: f.properties.STUSAB, inset: inset.id },
  geometry: { type: 'MultiPolygon', coordinates: polygonsOf(f.geometry).map(p => p.map(r => r.map(q => toSheet(inset, q)))) } }))) } });
usTopology.arcs = usTopology.arcs.map(arc => simplifyRing(arc, sheetTolerance));
const sheetFeatures = feature(usTopology, usTopology.objects.states).features.map(f => ({ ...f, geometry: { type: 'MultiPolygon',
  coordinates: polygonsOf(f.geometry).map(p => p.filter(r => r.length >= 4 && ringArea(r) > sheetTolerance ** 2)).filter(p => p.length) } }));
for (const inset of insets) {
  inset.land = sheetFeatures.filter(f => f.properties.inset === inset.id).flatMap(f => f.geometry.coordinates);
  // Rivers run over the land before rivers were carved (see above).
  const beds = inset.features.map(f => riverBeds.get(f.properties.STUSAB)).map(f => definitionFilter(inset, f));
  inset.riverBed = beds.flatMap(f => polygonsOf(f.geometry)).map(p => p.map(r => r.map(q => toSheet(inset, q))));
  inset.seaLand = inset.features.map(f => definitionFilter(inset, seaLands.get(f.properties.STUSAB)))
    .flatMap(f => polygonsOf(f.geometry)).map(p => p.map(r => r.map(q => toSheet(inset, q))));
}
const line = ps => 'M' + ps.map(p => p.join(',')).join('L');
const usBorders = mesh(usTopology, usTopology.objects.states, (a, b) => a !== b).coordinates.map(line).join('');
// Paths use relative moves ("l.012,-.034") to keep the file small.
const compact = n => String(round(n)).replace(/^(-?)0\./, '$1.');
const relativeLine = points => 'M' + points[0].map(compact).join(',') + 'l' + points.slice(1)
  .map((p, i) => [p[0] - points[i][0], p[1] - points[i][1]].map(compact).join(',')).join(',');
const usLandPolygons = sheetFeatures.flatMap(f => f.geometry.coordinates.map(p => p.map(r => relativeLine(r.slice(0, -1)) + 'z').join('')));
// Shorelines: sea coasts dark, lake and river shores light. Look just past the
// middle of each shoreline, on its water side, for a lake or river.
// The water beyond a shoreline is the sea (dark coast) only if it is off the
// land that remains once just the sea is removed; otherwise it is a lake or
// river (light shore). A narrow channel, where both sides test as land, is a river.
for (const inset of insets) { inset.onLandFinal = landTester(inset.land); inset.offSea = landTester(inset.seaLand); }
// Decide segment by segment (one shoreline arc can run from a bay out along
// the open coast), and write each unbroken run of one kind as one line.
const segmentKind = (inset, a, b) => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, eps = .03;
  const normal = [-(b[1] - a[1]) / length * eps, (b[0] - a[0]) / length * eps], middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [left, right] = [1, -1].map(side => [middle[0] + side * normal[0], middle[1] + side * normal[1]]);
  const [leftLand, rightLand] = [inset.onLandFinal(left), inset.onLandFinal(right)];
  // Water on both sides: a hair-thin strip left across the water where TIGER
  // splits it along a county line (the Golden Gate). It is not outlined.
  if (!leftLand && !rightLand) return 'skip';
  const water = leftLand ? right : left;
  return leftLand && rightLand ? 'shore' : inset.offSea(water) ? 'shore' : 'coast';
};
const shorelines = { coast: [], shore: [], skip: [] };
for (const arc of mesh(usTopology, usTopology.objects.states, (a, b) => a === b).coordinates) {
  const inset = insets.find(i => i.codes && inBox(arc[0], i.box)) ?? insets.at(-1);
  let run = [arc[0]], kind = null;
  for (let i = 1; i < arc.length; i++) {
    const next = segmentKind(inset, arc[i - 1], arc[i]);
    if (kind && next !== kind) { shorelines[kind].push(relativeLine(run)); run = [arc[i - 1]]; }
    kind = next; run.push(arc[i]);
  }
  if (kind) shorelines[kind].push(relativeLine(run));
}
const sheetSize = usViewBox.slice(2);

// Rivers: Natural Earth lines (scale rank ≤ 7), clipped to the land. No river
// may end on dry land short of the water it flows into: every river system
// must reach the sea, a lake, a wide river (all carved above) or a border.
// A system that does not is joined to the water through the full Natural
// Earth network; one that cannot be (a desert river ending in a sink) is left
// out. Mouths that stop just short of the shore are extended to it.
// Reaching any carved water counts: the sea, a lake, or a wide river channel
// (the Potomac's line ends at DC, where the tidal river channel takes over).
for (const inset of insets) inset.onLand = landTester(inset.land);
const reach = .35; // sheet units: about 1.4 km on the lower 48
const riverPieces = rivers.features.flatMap(f => riverLines(f).map(points => ({ f, points })))
  .map(piece => ({ ...piece, inset: insets.find(i => piece.points.some(p => inRegion(i, p))) })).filter(piece => piece.inset)
  .map(piece => ({ ...piece, sheet: piece.points.map(p => toSheet(piece.inset, p)) }));
// Natural Earth river pieces often stop a few hundred meters short of the
// next piece or of the river they join, so an end within about 1.2 km of
// another piece's line connects to it.
const joinReach = .012, cell = .05, cellOf = ([x, y]) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
const grid = new Map();
riverPieces.forEach((piece, i) => piece.points.forEach(p => {
  const k = cellOf(p); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([p, i]);
}));
const near = ([x, y]) => {
  const result = new Set();
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
    for (const [p, i] of grid.get(cellOf([x + dx * cell, y + dy * cell])) ?? []) if (Math.hypot(p[0] - x, p[1] - y) <= joinReach) result.add(i);
  return result;
};
const adjacency = riverPieces.map(() => new Set());
riverPieces.forEach((piece, i) => {
  for (const end of [piece.points[0], piece.points.at(-1)]) for (const j of near(end)) if (j !== i) { adjacency[i].add(j); adjacency[j].add(i); }
});
const neighbors = i => adjacency[i];
// An end reaches water when it is off the land, or within reach of it; the
// nearest such point is where a short mouth is extended to.
const waterNear = (inset, [x, y]) => {
  if (!inset.onLand([x, y])) return [x, y];
  for (let r = reach / 4; r <= reach; r += reach / 4) for (let k = 0; k < 16; k++) {
    const q = [x + r * Math.cos(k * Math.PI / 8), y + r * Math.sin(k * Math.PI / 8)];
    if (!inset.onLand(q)) return q.map(round);
  }
  return null;
};
riverPieces.forEach(piece => { piece.mouths = [piece.sheet[0], piece.sheet.at(-1)].map(end => waterNear(piece.inset, end)); });
const terminal = i => riverPieces[i].mouths.some(Boolean);
const kept = new Set(riverPieces.map((piece, i) => piece.f.properties.scalerank <= 7 ? i : -1).filter(i => i >= 0));
const settled = new Set(), joined = [], dropped = [];
for (const seed of kept) {
  if (settled.has(seed)) continue;
  const component = [seed]; settled.add(seed);
  for (let k = 0; k < component.length; k++) for (const j of neighbors(component[k])) if (kept.has(j) && !settled.has(j)) { settled.add(j); component.push(j); }
  if (component.some(terminal)) continue;
  // Breadth-first through the whole network to the nearest piece that
  // reaches water; add the pieces along that path.
  const from = new Map(component.map(i => [i, -1]));
  let goal = -1;
  for (let queue = [...component], k = 0; k < queue.length && goal < 0; k++) for (const j of neighbors(queue[k])) {
    if (from.has(j)) continue;
    from.set(j, queue[k]);
    if (terminal(j)) { goal = j; break; }
    queue.push(j);
  }
  const names = [...new Set(component.map(i => riverPieces[i].f.properties.name).filter(Boolean))].join(', ') || 'unnamed';
  if (goal < 0) { for (const i of component) kept.delete(i); dropped.push(names); continue; }
  for (let i = goal; i >= 0 && !component.includes(i); i = from.get(i)) { kept.add(i); settled.add(i); }
  joined.push(names);
}
const usRivers = insets.map(inset => landLineClipper(inset.riverBed)([...kept].map(i => riverPieces[i]).filter(piece => piece.inset === inset)
  .map(({ sheet, mouths }) => [...(mouths[0] && mouths[0] !== sheet[0] ? [mouths[0]] : []), ...sheet,
    ...(mouths[1] && mouths[1] !== sheet.at(-1) ? [mouths[1]] : [])]))).join('');
const usRiverStats = { pieces: kept.size, joined, dropped };
const insetFrames = insets.filter(i => i.codes).map(i => `<rect class="cities-inset" x="${i.box[0]}" y="${i.box[1]}" width="${i.box[2]}" height="${i.box[3]}"/>`).join('');
const usDescription = 'Blank map of the 50 states, Washington DC and Puerto Rico for placing cities. Albers equal-area; Alaska, Hawaii and Puerto Rico are insets at their own scales. Land: U.S. Census Bureau TIGER state boundaries minus TIGER bays, ocean, large lakes, reservoirs and wide rivers. River lines: Natural Earth, public domain. City answers: GeoNames, CC BY 4.0.';
const usSvg = [
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${usViewBox.join(' ')}" class="geographic-map cities-map cities-us-map" data-projection="Albers equal-area insets" aria-label="Blank map of the United States">`,
  `<title>Cities: US</title><desc>${escape(usDescription)}</desc>`, style, referenceStyle,
  '<style>.cities-inset{fill:none;stroke:#7f9aa5;stroke-width:.8;stroke-dasharray:4 3;vector-effect:non-scaling-stroke;pointer-events:none}</style>',
  '<style>.cities-us-land{fill:#e1d2b1;stroke:none;fill-rule:evenodd;pointer-events:none}.cities-shores{fill:none;stroke:#70afca;stroke-width:.6;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}</style>',
  tiles('cities-us-land', usLandPolygons, sheetSize),
  tiles('cities-shores', shorelines.shore, sheetSize),
  tiles('cities-borders', subpaths(usBorders), sheetSize),
  tiles('cities-coast', shorelines.coast, sheetSize),
  tiles('reference-river cities-rivers', subpaths(usRivers), sheetSize),
  `<g aria-hidden="true">${insetFrames}</g>`,
  '</svg>\n',
].join('\n');
const usManifest = {
  id: usId, title: 'Cities: US', projection: 'Albers equal-area insets', viewBox: usViewBox, wrapWidth: 0,
  insets: insets.map(({ id, center, parallels, scale, origin, box, regions }) => ({ id, center, parallels, scale, origin, box, regions })),
  sources: [statesSource, harborSource, rivers.source, sourceInfo],
  selection: { land: 'TIGER states minus TIGER bays, sounds and ocean (all), lakes and reservoirs over 20 km², rivers over 0.5 km²; Alaska simplified to about 200 m',
    rivers: `Natural Earth scale rank ≤ 7, connected to water; joined through the full network: ${usRiverStats.joined.join('; ') || 'none'}; left out (never reach water): ${usRiverStats.dropped.join('; ') || 'none'}`,
    cities: `Every GeoNames cities15000 place in the 50 states, DC (Washington only) and Puerto Rico, excluding feature codes ${[...excluded].join(', ')}` },
  stats: { cities: usCities.length, alternates: usCities.reduce((n, c) => n + c.names.length, 0), riverPieces: usRiverStats.pieces, svgBytes: Buffer.byteLength(usSvg) },
  regions: {},
};
const usPlacesJson = JSON.stringify(usPlaces);
await writeFile(new URL(`assets/maps/${usId}.svg`, root), usSvg);
await writeFile(new URL(`assets/maps/${usId}.places.json`, root), usPlacesJson + '\n');
await writeFile(new URL(`assets/maps/${usId}.manifest.json`, root), JSON.stringify(usManifest, null, 2) + '\n');
console.log(usId, { ...usManifest.stats, placesBytes: Buffer.byteLength(usPlacesJson) });
