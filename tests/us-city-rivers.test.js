import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import clipping from 'polygon-clipping';
import { readReferenceSource, landLineClipper } from '../scripts/reference-water.mjs';
import { connectRiverLines, selectUSCityRivers, selectRiverWater, trimRiverToBoundary } from '../scripts/us-city-rivers.mjs';

const data = await readReferenceSource('assets/maps/sources/ne_10m_rivers_lake_centerlines.v5.1.2.geojson.gz');
const courses = selectUSCityRivers(data.features);
const key = p => p.map(n => n.toFixed(6)).join(',');
function assertConnected(name, lines) {
  const vertices = new Map();
  lines.forEach((line, i) => line.forEach(p => {
    if (!vertices.has(key(p))) vertices.set(key(p), new Set());
    vertices.get(key(p)).add(i);
  }));
  const seen = new Set([0]), queue = [0];
  for (let i = 0; i < queue.length; i++) for (const p of lines[queue[i]]) for (const neighbor of vertices.get(key(p))) {
    if (!seen.has(neighbor)) { seen.add(neighbor); queue.push(neighbor); }
  }
  assert.equal(seen.size, lines.length, `${name}: disconnected reaches`);
}

test('each selected named course is continuous through all its river and lake reaches', () => {
  for (const { name, lines } of courses) assertConnected(name, lines);
  for (const name of ['Mississippi', 'Missouri', 'Ohio', 'Columbia', 'Snake', 'Colorado', 'Rio Grande', 'Yukon',
    'Hudson', 'Delaware', 'James', 'Illinois', 'Potomac', 'Connecticut', 'Sacramento', 'San Joaquin'])
    assert(courses.some(c => c.name === name), name);
});

test('the final SVG keeps every named river connected after projection and border trimming', () => {
  const svg = readFileSync(new URL('../assets/maps/cities-us.svg', import.meta.url), 'utf8');
  const groups = [...svg.matchAll(/<g data-river="([^"]+)">([\s\S]*?)<\/g>/g)];
  assert.equal(groups.length, courses.length);
  for (const [, name, paths] of groups) {
    const lines = [...paths.matchAll(/d="([^"]+)"/g)].flatMap(m => m[1].match(/M[^M]+/g))
      .map(d => d.slice(1).split('L').map(p => p.split(',').map(Number)));
    assertConnected(name, lines);
  }
});

test('international trimming preserves bends and closes internal border slivers', () => {
  const clip = landLineClipper([
    [[[0, 0], [1, 0], [1, 2], [0, 2], [0, 0]]],
    [[[1.01, 0], [2, 0], [2, 2], [1.01, 2], [1.01, 0]]],
  ]);
  assert.deepEqual(trimRiverToBoundary([[-1, 1], [.5, 1], [1.005, 1.5], [1.5, 1], [3, 1]], clip),
    [[0, 1], [.5, 1], [1.005, 1.5], [1.5, 1], [2, 1]]);
  assert.deepEqual(trimRiverToBoundary([[-2, 1], [-1, 1]], clip), []);
});

test('snapping closes source gaps and inserts tributary junctions without moving distant headwaters', () => {
  const lines = connectRiverLines([[[0, 0], [1, 0]], [[1.005, 0], [2, 0]], [[.5, 1], [.5, .005]]]);
  assert.deepEqual(lines[0].at(-1), lines[1][0]);
  assert(lines[0].some(p => key(p) === key(lines[2].at(-1))));
  assert.deepEqual(lines[2][0], [.5, 1]);
});

test('wide-river snippets are removed unless connected to a selected named course', () => {
  const box = (name, x, y) => ({ properties: { NAME: name }, geometry: { type: 'Polygon',
    coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]] } });
  const water = selectRiverWater([
    box('Known Riv', 0, 0), box('Known Riv', 1, 0), // Continuous tidal extension past the line's end.
    box('Known Riv', 4, 4), // Same name, but detached.
    box('Minor Riv', 0, 0), // Even intersecting polygons need a selected course.
    box(null, 0, 0),
  ], [{ aliases: ['Known'], lines: [[[-1, .5], [.5, .5]]] }], clipping.union);
  assert.equal(water.length, 1);
  assert.equal(Math.max(...water[0][0].map(p => p[0])), 2);
});
