// Continuous reference main stems, retaining reservoir centerlines and tidal water.
import assert from 'node:assert/strict';
import clipping from 'polygon-clipping';
import { readFile } from 'node:fs/promises';
import { readReferenceSource, riverLines, referenceStyle } from './reference-water.mjs';

const root = new URL('../', import.meta.url);
const round = n => +n.toFixed(3);
const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const path = ps => 'M' + ps.map(p => p.map(round).join(',')).join('L');
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const polygons = g => g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
const insideRing = ([x, y], ring) => {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) inside = !inside;
  }
  return inside;
};
const insidePolygon = (p, polygon) => insideRing(p, polygon[0]) && !polygon.slice(1).some(r => insideRing(p, r));

// Headwater and downstream anchors select the main stem rather than disconnected
// delta distributaries. IDs also disambiguate the Snake (mislabeled Columbia).
// Tributaries connect to a receiving river with a verified downstream outlet.
// Columbia's short confluence reach is stored under Snake ID 103 in Natural Earth.
// ID 250 includes the Apalachicola below Lake Seminole; name that outlet
// separately rather than labeling the Chattahoochee all the way to the Gulf.
const definitions = [
  ['Mississippi', [156, 3], [-95.18, 47.216], [-89.414, 28.935]],
  ['Missouri', [8], [-111.516, 46.362], [-90.133, 38.819], 'Mississippi'],
  ['Ohio', [92], [-79.991, 40.448], [-89.124, 36.98], 'Mississippi'],
  ['Arkansas', [131], [-106.381, 39.222], [-91.066, 33.793], 'Mississippi'],
  ['Tennessee', [169], [-83.969, 35.87], [-88.586, 37.09], 'Ohio'],
  ['Cumberland', [705], [-82.813, 37.053], [-88.434, 37.136], 'Ohio'],
  ['Yellowstone', [396], [-109.993, 44.055], [-103.947, 47.998], 'Missouri'],
  ['Platte', [603], [-100.31, 41.006], [-95.87, 41.05], 'Missouri'],
  ['North Platte', [398], [-106.43, 40.427], [-100.31, 41.006], 'Platte'],
  ['South Platte', [708], [-106.026, 39.24], [-100.31, 41.006], 'Platte'],
  ['Kansas', [937], [-96.855, 39.09], [-94.601, 39.118], 'Missouri'],
  ['Atchafalaya', [], [-91.74706, 31.03205], [-91.252697, 29.613409], 'Atchafalaya Bay'],
  ['Red', [414, 440], [-102.55, 34.808], [-91.74706, 31.03205], 'Atchafalaya'],
  ['Colorado', [163], [-105.846, 40.404], [-115.035, 31.966]],
  ['Green', [413], [-109.908, 43.369], [-109.87, 38.186], 'Colorado'],
  ['Columbia', [64, 103], [-115.865, 50.287], [-123.206, 46.167], 'Pacific tidal water'],
  ['Snake', [103], [-110.631, 43.837], [-119.03, 46.215], 'Columbia'],
  ['Rio Grande', [110], [-107.427, 37.776], [-97.139, 25.966]],
  ['Brazos', [345], [-100.501, 32.905], [-95.383, 28.881]],
  ['Sacramento', [167], [-122.425, 41.254], [-121.689, 38.148], 'San Francisco Bay'],
  ['San Joaquin', [249], [-118.737, 37.096], [-121.445, 38.004], 'San Francisco Bay'],
  ['Hudson', [326], [-74.075, 44.1], [-73.949, 41.309], 'New York Harbor'],
  ['Delaware', [791], [-74.619, 42.435], [-75.024, 40.016], 'Delaware Bay'],
  ['Susquehanna', [439], [-74.882, 42.818], [-76.077, 39.56], 'Chesapeake Bay'],
  ['Potomac', [370], [-78.325, 39.639], [-77.068, 38.902], 'Chesapeake Bay'],
  ['Connecticut', [524], [-71.18, 45.162], [-72.379, 41.366]],
  ['Apalachicola', [250], [-84.875885, 30.719062], [-84.973744, 29.7508]],
  ['Chattahoochee', [250], [-83.746246, 34.715644], [-84.873931, 30.719306], 'Apalachicola'],
  ['Savannah', [254], [-82.819, 34.366], [-80.891, 32.032]],
  ['Tugaloo', [252], [-83.35558, 34.708319], [-82.818593, 34.366034], 'Savannah'],
  ['Chattooga', [253], [-83.120595, 35.076239], [-83.35558, 34.708319], 'Tugaloo'],
  ['Yukon', [53], [-134.916, 61.568], [-164.482, 62.745], null, 'alaska'],
  ['Kuskokwim', [234], [-154.721, 63.079], [-161.881, 60.704], 'Kuskokwim Bay', 'alaska'],
];

export function closestPoint(p, lines) {
  let best = { distance: Infinity };
  for (const points of lines) for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const point = [a[0] + t * dx, a[1] + t * dy];
    const d = distance(p, point);
    if (d < best.distance) best = { point, distance: d, points, index: i };
  }
  return best;
}

// Build a graph before rendering: joining a MultiLineString with repeated M
// commands hides gaps. Only tiny source endpoint mismatches may be bridged.
export function continuousMainStem(lines, start, end, name) {
  const nodes = [], lookup = new Map();
  const node = p => {
    const key = p.map(n => n.toFixed(6)).join(',');
    if (!lookup.has(key)) { lookup.set(key, nodes.length); nodes.push({ p, edges: new Map() }); }
    return lookup.get(key);
  };
  const edge = (a, b) => {
    const weight = distance(nodes[a].p, nodes[b].p);
    nodes[a].edges.set(b, weight); nodes[b].edges.set(a, weight);
  };
  const ids = lines.map(ps => ps.map(node));
  for (const line of ids) for (let i = 1; i < line.length; i++) edge(line[i - 1], line[i]);
  const joins = [];
  for (let i = 0; i < lines.length; i++) for (const endpoint of [0, lines[i].length - 1]) {
    const a = ids[i][endpoint], p = nodes[a].p;
    for (let j = 0; j < lines.length; j++) if (i !== j) {
      let best = { distance: Infinity };
      // Connect endpoints to existing vertices, preserving source bends.
      for (const b of ids[j]) {
        const d = distance(p, nodes[b].p);
        if (d < best.distance) best = { distance: d, b };
      }
      if (best.distance > 0 && best.distance <= .04) { edge(a, best.b); joins.push(best.distance); }
    }
  }
  const nearest = p => nodes.reduce((best, n, i) => distance(p, n.p) < distance(p, nodes[best].p) ? i : best, 0);
  const from = nearest(start), to = nearest(end);
  assert(distance(nodes[from].p, start) < .1 && distance(nodes[to].p, end) < .1, `${name}: missing route anchor`);
  const pending = new Set(nodes.map((_, i) => i));
  const distances = nodes.map(() => Infinity), previous = []; distances[from] = 0;
  while (pending.size) {
    let current;
    for (const i of pending) if (current === undefined || distances[i] < distances[current]) current = i;
    assert(Number.isFinite(distances[current]), `${name}: disconnected main stem`);
    pending.delete(current);
    if (current === to) break;
    for (const [next, length] of nodes[current].edges) if (distances[current] + length < distances[next]) {
      distances[next] = distances[current] + length; previous[next] = current;
    }
  }
  const route = [];
  for (let i = to; i !== undefined; i = previous[i]) route.push(nodes[i].p);
  route.reverse();
  assert(route.length > 20, `${name}: incomplete main stem`);
  return { route, maxSourceJoinDegrees: Math.max(0, ...joins) };
}

// Interpolate international crossings once, never clip against individual state
// fills: that would erase boundary rivers and break reservoir crossings.
function trimAtLatitude(points, latitude) {
  const i = points.findIndex(p => p[1] < latitude);
  assert(i > 0);
  const a = points[i - 1], b = points[i], t = (latitude - a[1]) / (b[1] - a[1]);
  return [[a[0] + t * (b[0] - a[0]), latitude], ...points.slice(i)];
}
function trimAtLongitude(points, longitude) {
  const i = points.findIndex(p => p[0] < longitude);
  assert(i > 0);
  const a = points[i - 1], b = points[i], t = (longitude - a[0]) / (b[0] - a[0]);
  return [[longitude, a[1] + t * (b[1] - a[1])], ...points.slice(i)];
}

export async function usStateRivers(projectors, coastlines) {
  const data = await readReferenceSource('assets/maps/sources/ne_10m_rivers_lake_centerlines.v5.1.2.geojson.gz', 'bb854a900ecbd3b408df46d5e16e3e0f974ba55993f9d8b5c26e855273c0905a');
  const atchafalaya = await readReferenceSource('assets/maps/sources/ne_10m_atchafalaya.v5.1.2.geojson.gz', '96e040b31f4c1c573a192e7d69a236122cbc575d64cee93429f69a5944d71fee');
  atchafalaya.source.url = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_rivers_north_america.geojson';
  atchafalaya.source.selection = 'Features named Atchafalaya River, retaining lake centerlines.';
  const tidalSource = JSON.parse(await readFile(new URL('assets/maps/sources/tiger-us-river-outlets.source.json', root)));
  const tidal = await readReferenceSource(tidalSource.file, tidalSource.sha256);
  const inletSource = JSON.parse(await readFile(new URL('assets/maps/sources/tiger-sf-bay-inlets.source.json', root)));
  const inlets = await readReferenceSource(inletSource.file, inletSource.sha256);
  const isBayArea = f => {
    const [lon, lat] = polygons(f.geometry)[0][0][0];
    return lon > -123 && lon < -120 && lat > 37 && lat < 39;
  };
  // Union in geographic coordinates before projection/rounding. Keep the actual
  // connected bay, not administrative tile seams or isolated delta ponds.
  const bayComponents = clipping.union(...[...tidal.features.filter(isBayArea), ...inlets.features]
    .flatMap(f => polygons(f.geometry)));
  const bay = bayComponents.find(p => insidePolygon([-122.4, 37.85], p));
  assert(bay, 'Missing San Francisco Bay water');
  const passages = Object.entries({
    'Delta confluence': [-121.85, 38.06], 'Suisun Bay': [-122.02, 38.06],
    'Carquinez Strait': [-122.23, 38.06], 'San Pablo Bay': [-122.4, 38.03],
    'San Pablo Strait': [-122.43, 37.92], 'San Francisco Bay': [-122.4, 37.85],
    'Golden Gate': [-122.48, 37.82], 'Pacific Ocean': [-122.55, 37.82],
  }).map(([name, coordinate]) => {
    assert(insidePolygon(coordinate, bay), `San Francisco outlet disconnected at ${name}`);
    return { name, coordinate, point: projectors.contiguous(coordinate) };
  });
  const bayPolygon = bay.map(r => r.map(projectors.contiguous));
  const waters = tidal.features.filter(f => !isBayArea(f)).map(f => ({ name: f.properties.NAME,
    polygons: polygons(f.geometry).map(poly => poly.map(r => r.map(projectors[r[0][0] < -130 ? 'alaska' : 'contiguous']))) }));
  waters.push({ name: 'San Francisco Bay system', polygons: [bayPolygon], minimumWidth: 1.3 });
  const rivers = definitions.map(([name, ids, start, end, outlet, inset = 'contiguous']) => {
    const sourceLines = (name === 'Atchafalaya' ? atchafalaya.features : data.features.filter(f => ids.includes(f.properties.rivernum))).flatMap(riverLines);
    let { route, maxSourceJoinDegrees } = continuousMainStem(sourceLines, start, end, name);
    if (name === 'Columbia') route = trimAtLatitude(route, 49);
    if (name === 'Yukon') route = trimAtLongitude(route, -141);
    if (name === 'Colorado') {
      // The international boundary leaves the river at 32°29′35″ N.
      const tail = trimAtLatitude(route, 32.493056);
      const crossing = route.findIndex(p => p[1] < 32.493056);
      route = [...route.slice(0, crossing), tail[0]];
      outlet = 'Mexico continuation';
    }
    return { name, ids, outlet: outlet ?? 'coast', inset, maxSourceJoinDegrees, points: route.map(projectors[inset]) };
  });
  const tidalRivers = {
    Atchafalaya: ['Atchafalaya Riv', 'Lower Atchafalaya Riv'], Columbia: ['Columbia Riv'],
    Hudson: ['Hudson Riv'], Delaware: ['Delaware Riv'], Susquehanna: ['Susquehanna Riv'],
    Potomac: ['Potomac Riv'], Kuskokwim: ['Kuskokwim Riv'],
  };
  for (const river of rivers) {
    const parent = rivers.find(r => r.name === river.outlet);
    const bayRiver = ['Sacramento', 'San Joaquin'].includes(river.name);
    const targets = bayRiver ? bayPolygon : parent ? [parent.points] : tidalRivers[river.name]
      ? waters.filter(w => tidalRivers[river.name].includes(w.name)).flatMap(w => w.polygons.map(p => p[0]))
      : coastlines[river.inset];
    const end = river.points.at(-1);
    const closest = bayRiver && insidePolygon(end, bayPolygon)
      ? { point: end, distance: 0 } : closestPoint(end, targets);
    assert(closest.distance < 2, `${river.name}: outlet is ${closest.distance.toFixed(3)} units from receiving water`);
    // Preserve a real confluence vertex in the receiving river as well.
    const point = closest.point.map(round);
    if (parent) closest.points.splice(closest.index, 0, point);
    river.points.push(point);
    river.outletGap = round(closest.distance);
    river.outletPoint = point;
  }
  const waterPaths = waters.flatMap(w => {
    // A same-color, non-scaling shoreline stroke keeps subpixel channels open
    // at overview scale without introducing a fictional river across the bay.
    const style = w.minimumWidth
      ? `fill:var(--ocean,#b5d7e3);stroke:var(--ocean,#b5d7e3);stroke-width:${w.minimumWidth};stroke-linejoin:round;stroke-linecap:round`
      : 'stroke:none';
    return w.polygons.map(p => `<path class="reference-lake" style="${style}" data-tidal-water="${escape(w.name ?? 'Unnamed water')}" d="${p.map(r => path(r) + 'Z').join('')}"/>`);
  }).join('\n');
  const riverPaths = rivers.map(r => `<path class="reference-river" data-river="${r.name}" d="${path(r.points)}"><title>${r.name}${r.name === 'Colorado' ? ' — continues through Mexico to the Gulf of California' : ''}</title></path>`).join('\n');
  const colorado = rivers.find(r => r.name === 'Colorado');
  const tip = colorado.points.at(-1), before = colorado.points.at(-2);
  const angle = Math.atan2(tip[1] - before[1], tip[0] - before[0]);
  const arrow = [-.6, .6].map(offset => [tip[0] - 3 * Math.cos(angle + offset), tip[1] - 3 * Math.sin(angle + offset)]);
  const continuation = `<path class="reference-river" data-continuation="Mexico" d="${path([arrow[0], tip, arrow[1]])}"><title>Colorado River continues through Mexico to the Gulf of California</title></path>`;
  const svg = `${referenceStyle}<g class="reference-water" aria-hidden="true" pointer-events="none">\n${waterPaths}\n${riverPaths}\n${continuation}\n</g>`;
  return { svg, manifest: { sources: [data.source, atchafalaya.source, tidalSource, inletSource],
    note: 'Continuous main stems include reservoir centerlines; Census polygons retain wide tidal outlets. Columbia and Yukon begin at the Canadian border. Colorado ends at its downstream crossing into Mexico. Rivers are geographic context, not quiz targets.',
    rivers: rivers.map(({ name, ids, outlet, inset, maxSourceJoinDegrees, points, outletGap, outletPoint }) => ({ name, ids, outlet, inset, maxSourceJoinDegrees, vertices: points.length, outletGap, outletPoint })),
    sanFranciscoBay: { minimumChannelWidth: 1.3, passages },
    tidalWaterFeatures: waters.length } };
}
