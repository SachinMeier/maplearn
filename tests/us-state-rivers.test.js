import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import clipping from 'polygon-clipping';
import { closestPoint, continuousMainStem } from '../scripts/us-state-rivers.mjs';
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const svg = read('assets/maps/us-states.svg');
const manifest = JSON.parse(read('assets/maps/us-states.manifest.json')).referenceWater;
const rings = d => [...d.matchAll(/M([^MZ]+)/g)].map(m => m[1].split('L').map(p => p.split(',').map(Number)));
const rivers = new Map([...svg.matchAll(/data-river="([^"]+)" d="([^"]+)"/g)].map(m => [m[1], rings(m[2])]));
const shores = [...svg.matchAll(/data-border-owners="([^"]+)" d="([^"]+)"/g)]
  .filter(m => !m[1].includes(' ')).flatMap(m => rings(m[2]));
const inside = (p, ring) => {
  let odd = false;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) odd = !odd;
  }
  return odd;
};
const inPolygon = (p, poly) => inside(p, poly[0]) && !poly.slice(1).some(r => inside(p, r));

test('US rivers use pinned sources and one continuous main stem per river', () => {
  assert.equal(rivers.size, 33);
  assert.equal(manifest.rivers.length, rivers.size);
  for (const source of manifest.sources) {
    const raw = gunzipSync(readFileSync(new URL('../' + source.file, import.meta.url)));
    assert.equal(createHash('sha256').update(raw).digest('hex'), source.sha256);
  }
  for (const river of manifest.rivers) {
    const lines = rivers.get(river.name);
    assert.equal(lines.length, 1, `${river.name}: broken SVG subpaths`);
    assert.equal(lines[0].length, river.vertices);
    assert(lines[0].flat().every(Number.isFinite));
    assert(river.maxSourceJoinDegrees <= .04);
    assert.deepEqual(lines[0].at(-1), river.outletPoint);
  }
  assert.match(svg, /class="reference-water" aria-hidden="true" pointer-events="none"/);
  assert.equal([...svg.matchAll(/data-country="/g)].length, 50);
});

test('every tributary meets its receiving river and drains to a coastal or international outlet', () => {
  const entries = new Map(manifest.rivers.map(r => [r.name, r]));
  for (const r of manifest.rivers) {
    if (rivers.has(r.outlet)) {
      assert(closestPoint(r.outletPoint, rivers.get(r.outlet)).distance < .002, `${r.name}: disconnected confluence`);
    } else if (['coast', 'Mexico continuation'].includes(r.outlet)) {
      assert(closestPoint(r.outletPoint, shores).distance < .002, `${r.name}: landlocked outlet`);
    }
    const seen = new Set(); let cursor = r;
    while (entries.has(cursor.outlet)) {
      assert(!seen.has(cursor.name), 'Drainage cycle'); seen.add(cursor.name); cursor = entries.get(cursor.outlet);
    }
    assert(cursor.outlet === 'coast' || cursor.outlet === 'Mexico continuation' || /Bay|Harbor|tidal water/.test(cursor.outlet));
  }
  assert.match(svg, /data-continuation="Mexico"/);
});

test('tidal outlets form connected water polygons reaching the visible coast', () => {
  const polygons = [...svg.matchAll(/data-tidal-water="[^"]+" d="([^"]+)"/g)].map(m => rings(m[1]));
  const water = clipping.union(...polygons);
  for (const r of manifest.rivers.filter(r => /Bay|Harbor|tidal water/.test(r.outlet))) {
    const components = water.filter(p => inPolygon(r.outletPoint, p) || closestPoint(r.outletPoint, p).distance < .002);
    assert(components.length, `${r.name}: does not meet tidal water`);
    assert(components.some(p => shores.some(s => s.some(v => inPolygon(v, p)))), `${r.name}: tidal water is disconnected from coast`);
  }
});

test('main-stem assembly rejects disconnected sources instead of drawing a straight bridge', () => {
  const segment = x => Array.from({ length: 30 }, (_, i) => [x + i * .001, 0]);
  assert.throws(() => continuousMainStem([segment(0), segment(1)], [0, 0], [1.029, 0], 'broken'), /disconnected/);
  const { route } = continuousMainStem([segment(0), segment(.03).reverse()], [0, 0], [.059, 0], 'joined');
  assert.deepEqual(route[0], [0, 0]);
  assert.deepEqual(route.at(-1), [.059, 0]);
});

test('both California rivers share one water polygon through the Golden Gate to open Pacific water', () => {
  const match = svg.match(/data-tidal-water="San Francisco Bay system" d="([^"]+)"/);
  assert(match, 'Missing connected Bay system');
  const bay = rings(match[1]);
  for (const { name, point } of manifest.sanFranciscoBay.passages) {
    assert(inPolygon(point, bay), `Missing passage: ${name}`);
  }
  for (const name of ['Sacramento', 'San Joaquin']) {
    const mouth = rivers.get(name)[0].at(-1);
    assert(inPolygon(mouth, bay) || closestPoint(mouth, bay).distance < .002, `${name}: disconnected from the Bay`);
  }
  const ocean = manifest.sanFranciscoBay.passages.find(p => p.name === 'Pacific Ocean').point;
  const california = rings(svg.match(/data-country="CA"[^>]*>[\s\S]*?<path class="region-fill" d="([^"]+)"/)[1]);
  assert(!california.reduce((inLand, ring) => inLand !== inside(ocean, ring), false), 'Pacific endpoint must reach open water, not an inland shoreline');
});


test('Georgia border rivers retain their upstream and downstream connections', () => {
  const drainage = Object.fromEntries(manifest.rivers.map(r => [r.name, r.outlet]));
  assert.equal(drainage.Chattahoochee, 'Apalachicola');
  assert.equal(drainage.Apalachicola, 'coast');
  assert.equal(drainage.Chattooga, 'Tugaloo');
  assert.equal(drainage.Tugaloo, 'Savannah');
  assert.equal(drainage.Savannah, 'coast');
  for (const [tributary, parent] of [['Chattahoochee', 'Apalachicola'], ['Chattooga', 'Tugaloo'], ['Tugaloo', 'Savannah']]) {
    // The border system must meet the beginning of its downstream main stem,
    // not stop at a reservoir or jump to an unrelated point along the coast.
    const mouth = rivers.get(tributary)[0].at(-1), head = rivers.get(parent)[0][0];
    assert(Math.hypot(mouth[0] - head[0], mouth[1] - head[1]) < .1, `${tributary}: missing border-river junction`);
  }
});

test('border rivers share detailed Census edges across the states they follow', () => {
  // Count exact segments in either direction, allowing for confluence insertions.
  const edge = (a, b) => [a, b].sort().join(' ');
  const borders = new Map();
  for (const [, owners, d] of svg.matchAll(/data-border-owners="([^"]+)" d="([^"]+)"/g)) {
    if (!owners.includes(' ') && !['AZ', 'TX'].includes(owners)) continue;
    for (const line of rings(d)) for (let i = 1; i < line.length; i++) {
      borders.set(edge(line[i - 1], line[i]), owners);
    }
  }
  const minimum = {
    Mississippi: { 'MN WI': 390, 'IA WI': 260, 'IA IL': 550, 'IL MO': 840, 'KY MO': 160,
      'MO TN': 150, 'AR TN': 380, 'AR MS': 720, 'LA MS': 700 },
    Missouri: { 'NE SD': 360, 'IA NE': 620, 'MO NE': 200, 'KS MO': 360 },
    Ohio: { 'OH WV': 860, 'KY OH': 460, 'IN KY': 870, 'IL KY': 300 },
    Tennessee: { 'AL MS': 14 }, Red: { 'OK TX': 1780, 'AR TX': 250 },
    Colorado: { 'AZ NV': 280, 'AZ CA': 620, AZ: 95 }, Columbia: { 'OR WA': 280 },
    Snake: { 'ID OR': 560, 'ID WA': 115 }, 'Rio Grande': { 'NM TX': 120, TX: 5300 },
    Delaware: { 'NY PA': 350, 'NJ PA': 510 }, Potomac: { 'MD WV': 275, 'MD VA': 175 },
    Connecticut: { 'NH VT': 1030 }, Chattahoochee: { 'AL GA': 570, 'FL GA': 75 },
    Chattooga: { 'GA SC': 175 }, Tugaloo: { 'GA SC': 175 }, Savannah: { 'GA SC': 1180 },
  };
  for (const [name, expected] of Object.entries(minimum)) {
    const [line] = rivers.get(name);
    const counts = {};
    for (let i = 1; i < line.length; i++) {
      const owner = borders.get(edge(line[i - 1], line[i]));
      if (owner) counts[owner] = (counts[owner] ?? 0) + 1;
    }
    for (const [owner, count] of Object.entries(expected)) {
      assert(counts[owner] >= count, `${name} lost detail on ${owner}`);
    }
  }
});

test('Mississippi outflow and Red meet at the head of the Atchafalaya', () => {
  const [channel] = rings(svg.match(/data-channel="Old River Outflow Channel" d="([^"]+)"/)[1]);
  assert.deepEqual(channel, manifest.channel.points);
  assert(rivers.get('Mississippi')[0].some(p => String(p) === String(channel[0])));
  assert.deepEqual(channel.at(-1), rivers.get('Red')[0].at(-1));
  assert.deepEqual(channel.at(-1), rivers.get('Atchafalaya')[0][0]);
});
