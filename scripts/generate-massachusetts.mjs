// Offline Massachusetts town microregions. All geometry uses the same projection
// and SVG camera; no geocoder or map service is needed during play.
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { topology } from 'topojson-server';
import { feature } from 'topojson-client';
import clipping from 'polygon-clipping';
import { readReferenceSource, riverLines, referenceStyle } from './reference-water.mjs';
import { simplifyLine, transitLineStyle, transitStationStyle, stationNodes } from './transit.mjs';

const root = new URL('../', import.meta.url);
const read = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const round = n => +n.toFixed(3);
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const polygons = g => g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
const line = points => 'M' + points.map(p => p.join(',')).join('L');
const path = g => polygons(g).map(p => p.map(r => line(r) + 'Z').join('')).join('');
const sourceStates = (await read('assets/maps/us-states.manifest.json')).source;
const sourceTowns = {
  file: 'assets/maps/sources/massachusetts-town-halls-massgis.geojson.gz',
  sha256: '5722beddb828ed296047f51ad41d582fa64ac3649c159184c8f3a9af7e09cc22',
  url: 'https://services1.arcgis.com/hGdibHYSPO59RG1h/arcgis/rest/services/Town_and_City_Halls/FeatureServer/0/query?where=1%3D1&outFields=NAME%2CCITY&outSR=4326&returnGeometry=true&orderByFields=CITY&f=geojson',
  documentation: 'https://www.mass.gov/info-details/massgis-data-town-and-city-halls',
  attribution: 'MassGIS; Massachusetts Emergency Management Agency GIS Program with Regional Planning Agencies',
  retrieved: '2026-10-21',
  note: 'Town and city hall points stand in for town centers. Circles are enlarged quiz targets, not municipal boundaries.',
};
async function source(s) {
  const raw = gunzipSync(await readFile(new URL(s.file, root)));
  assert.equal(createHash('sha256').update(raw).digest('hex'), s.sha256, 'Source checksum changed');
  return JSON.parse(raw).features;
}
const states = await source(sourceStates);
const halls = await source(sourceTowns);
const names = await read('data/massachusetts-towns.json');
assert.equal(new Set(names).size, names.length);

// North-up local equirectangular projection, true scale at 42.2° N.
// Tight geographic bounds include all Massachusetts islands and nearby states.
const extent = [-73.65, 41.17, -69.85, 43.04];
const scale = 470, cosine = Math.cos(42.2 * Math.PI / 180);
const project = ([lon, lat]) => [round((lon - extent[0]) * cosine * scale), round((extent[3] - lat) * scale)];
const [width, height] = project([extent[2], extent[1]]);
const viewBox = [0, 0, width, height];
const clip = [[[extent[0], extent[1]], [extent[2], extent[1]], [extent[2], extent[3]], [extent[0], extent[3]], [extent[0], extent[1]]]];
const neighbors = new Set(['MA', 'NY', 'VT', 'NH', 'ME', 'CT', 'RI']);
const features = states.filter(f => neighbors.has(f.properties.STUSAB)).map(f => ({
  type: 'Feature', properties: { code: f.properties.STUSAB, name: f.properties.NAME },
  geometry: { type: 'MultiPolygon', coordinates: clipping.intersection(polygons(f.geometry), clip)
    .map(p => p.map(r => r.map(project))) },
})).filter(f => f.geometry.coordinates.length);
const topo = topology({ states: { type: 'FeatureCollection', features } });
const land = feature(topo, topo.objects.states).features;
// Shared arcs are drawn once, separately from unstroked land fills.
const border = topo.arcs.map(arc => line(arc)).join('');
const towns = names.map(name => {
  const matches = halls.filter(f => f.properties.CITY === name.toUpperCase());
  assert.equal(matches.length, 1, `Expected one town hall for ${name}`);
  const coordinates = matches[0].geometry.coordinates;
  return { code: `MA-${name.toUpperCase().replaceAll(' ', '-')}`, name, coordinates, anchor: project(coordinates) };
}).sort((a, b) => a.name.localeCompare(b.name));
for (const town of towns) {
  // Uniform town targets; nearby circles intentionally overlap.
  town.radius = 12;
  const [x, y] = town.anchor, r = town.radius;
  town.focusBox = [x - r, y - r, r * 2, r * 2].map(round);
  assert(x - r > 0 && y - r > 0 && x + r < width && y + r < height);
}

// USGS NHD main stems: one continuous centerline per river, through wide water
// and across state lines, so every river continues into neighboring states
// with the same line style.
const riverSource = await read('assets/maps/sources/nhd-massachusetts-river-flowlines.source.json');
const riverData = await readReferenceSource(riverSource.file, riverSource.sha256);
const riverNames = ['Charles River', 'Connecticut River', 'Housatonic River', 'Merrimack River', 'Neponset River'];
assert.deepEqual([...new Set(riverData.features.map(f => f.properties.GNIS_NAME))].sort(), riverNames);
// The Census coastline is generalized (1:500,000) and fills small harbors such
// as Boston's inner harbor, so NHD's true mouths can sit just inland. Coastline
// arcs are those owned by one state, excluding the rectangular map frame.
const arcOwners = topo.arcs.map(() => 0);
const countArcs = arcs => typeof arcs === 'number' ? arcOwners[arcs < 0 ? ~arcs : arcs]++ : arcs.forEach(countArcs);
for (const geometry of topo.objects.states.geometries) countArcs(geometry.arcs);
const onFrame = ([x, y]) => x < .01 || y < .01 || x > width - .01 || y > height - .01;
const coastline = topo.arcs.filter((_, i) => arcOwners[i] === 1).flatMap(arc => arc.slice(1).map((b, k) => [arc[k], b]))
  .filter(([a, b]) => !(onFrame(a) && onFrame(b)));
const nearestCoast = p => coastline.reduce((best, [a, b]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  const q = [round(a[0] + t * dx), round(a[1] + t * dy)], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
  return d < best.d ? { q, d } : best;
}, { d: Infinity });
const onLand = p => land.some(f => polygons(f.geometry).some(polygon => polygon.reduce((inside, ring) => {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[j];
    if ((y1 > p[1]) !== (y2 > p[1]) && p[0] < (x2 - x1) * (p[1] - y1) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}, false)));
const riverMouths = {};
const rivers = referenceStyle + '<g class="reference-water" aria-hidden="true" pointer-events="none">' + riverNames.map(name => {
  const reaches = riverData.features.filter(f => f.properties.GNIS_NAME === name);
  assert.equal(new Set(reaches.map(f => f.properties.LevelPathI)).size, 1, `${name}: expected one main stem`);
  const lines = reaches.flatMap(riverLines).map(points => points.map(project));
  // NHD digitizes downstream; the lowest hydrologic sequence is the mouth reach.
  const outlet = reaches.reduce((a, b) => a.properties.Hydroseq < b.properties.Hydroseq ? a : b);
  const mouth = riverLines(outlet).at(-1).at(-1);
  const projectedMouth = project(mouth);
  if (onLand(projectedMouth)) {
    const { q, d } = nearestCoast(projectedMouth);
    assert(d < 12, `${name}: mouth is ${d} units from the coastline`);
    lines.push([projectedMouth, q]);
    riverMouths[name] = { mouth, extendedToCoastline: round(d) };
  } else riverMouths[name] = { mouth, extendedToCoastline: 0 };
  return `<g data-river="${name}"><path class="reference-river" d="${lines.map(line).join('')}"/></g>`;
}).join('\n') + '</g>';
// MBTA subway (rapid transit) and commuter rail: thin lines in official MBTA
// colors with small station nodes, drawn over the town targets (even solved,
// opaque ones) but never intercepting their clicks. The Silver
// Line (bus rapid transit) and seasonal/special-event rail (CapeFLYER,
// Foxboro) are omitted.
const transitSources = Object.fromEntries(await Promise.all(Object.entries({
  rapidTransitLines: 'mbta-rapid-transit-lines-massgis', rapidTransitStops: 'mbta-rapid-transit-stops-massgis',
  commuterRailLines: 'mbta-commuter-rail-lines-massgis', commuterRailStations: 'mbta-commuter-rail-stations-massgis',
}).map(async ([key, name]) => [key, await read(`assets/maps/sources/${name}.source.json`)])));
const transitData = Object.fromEntries(await Promise.all(Object.entries(transitSources)
  .map(async ([key, s]) => [key, (await readReferenceSource(s.file, s.sha256)).features])));
const subwayColors = { GREEN: '#00843D', ORANGE: '#ED8B00', BLUE: '#003DA5', RED: '#DA291C' };
const commuterRailColor = '#80276C';
const transitLine = features => features.flatMap(riverLines).map(points => line(simplifyLine(points.map(project), .1))).join('');
const commuterRail = transitData.commuterRailLines.filter(f => f.properties.COMMRAIL === 'Y');
const transitGroups = [
  { name: 'Commuter Rail', color: commuterRailColor, features: commuterRail },
  ...Object.entries(subwayColors).map(([name, color]) => ({ name: name[0] + name.slice(1).toLowerCase() + ' Line', color,
    features: transitData.rapidTransitLines.filter(f => f.properties.LINE === name) })),
];
for (const group of transitGroups) assert(group.features.length, `Missing transit: ${group.name}`);
const subwayStops = transitData.rapidTransitStops.filter(f => f.properties.LINE.split('/').some(l => l in subwayColors));
const railStations = transitData.commuterRailStations.filter(f => f.properties.C_RAILSTAT === 'Y');
const stationPoints = [...subwayStops, ...railStations].map(f => project(f.geometry.coordinates));
const transitLines = transitGroups.map(g => `<path class="transit-line" data-line="${g.name}" stroke="${g.color}" d="${transitLine(g.features)}"/>`).join('\n');
const transit = `<style>${transitLineStyle}${transitStationStyle}</style><g class="transit" aria-hidden="true" pointer-events="none">\n${transitLines}\n${stationNodes(stationPoints)}\n</g>`;
// Station nodes stay hidden until the camera shows at least 4 CSS px per map
// unit (about 17 px per km), where neighboring downtown stops no longer merge.
const stationDetailScale = 4;
const transitThumbnail = transitGroups.map(g => `<path fill="none" stroke="${g.color}" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" d="${g.features.flatMap(riverLines).map(points => line(simplifyLine(points.map(project), 1))).join('')}"/>`).join('\n');

const id = 'massachusetts-towns', title = 'Massachusetts Towns';
const note = `${towns.length} cities and towns, including the seven requested additions. Town hall locations represent each municipality; dashed circles are clickable microregions, not town boundaries. Barnstable is represented by its town hall in Hyannis. Salisbury represents the municipality containing Salisbury Beach. Concord is in Massachusetts. All islands remain in geographic position.`;
const desc = `${sourceStates.attribution}. ${sourceTowns.attribution}. ${note} MBTA subway and commuter rail: ${transitSources.rapidTransitLines.attribution}.`;
const style = `<style>
.massachusetts-map{background:#b5d7e3}
.massachusetts-map .state-land{fill:#c8c4b6;stroke:none!important;fill-rule:evenodd;pointer-events:none}
.massachusetts-map .state-land[data-state="MA"]{fill:var(--land,#e1d2b1)}
.massachusetts-map .border-mesh{fill:none;stroke:#151a1b;stroke-width:.8;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}
.massachusetts-map .hit-area{fill:#f7ecd2;fill-opacity:.22;stroke:#151a1b;stroke-width:1;stroke-dasharray:3 3;vector-effect:non-scaling-stroke;cursor:pointer}
.massachusetts-map .town-dot{fill:#79603a;stroke:none!important;pointer-events:none}
.massachusetts-map .solved .hit-area{fill:var(--solved,#a7cba0);fill-opacity:.45}
.massachusetts-map .solved .town-dot{fill:#39733a}
.massachusetts-map .map-region:focus-visible .hit-area{stroke:#00517a;stroke-width:2}
.massachusetts-map .transit-station{opacity:0;transition:opacity .2s}
.massachusetts-map.show-detail .transit-station{opacity:1}
@media(hover:hover){.massachusetts-map .map-region:hover .hit-area{filter:brightness(1.15)}}
</style>`;
const background = land.map(f => `<path class="state-land" data-state="${f.properties.code}" d="${path(f.geometry)}"/>`).join('\n')
  + `\n<path class="border-mesh" d="${border}"/>`;
const circles = towns.map(t => {
  const [x, y] = t.anchor;
  return `<g data-country="${t.code}" class="map-region" data-focus-box="${t.focusBox.join(' ')}"><title>${escape(t.name)}</title><circle class="hit-area" cx="${x}" cy="${y}" r="${t.radius}"/><circle class="town-dot region-fill" cx="${x}" cy="${y}" r="2.1"/></g>`;
}).join('\n');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}" class="geographic-map massachusetts-map" data-detail-scale="${stationDetailScale}" aria-label="${title} map"><title>${title}</title><desc>${escape(desc)}</desc>${style}\n${background}\n${rivers}\n${circles}\n${transit}\n</svg>\n`;
const thumbnail = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}"><title>${title}</title><desc>${escape(desc)}</desc>
${land.map(f => `<path fill="${f.properties.code === 'MA' ? '#e1d2b1' : '#c8c4b6'}" stroke="#364747" stroke-width="1.5" fill-rule="evenodd" d="${path(f.geometry)}"/>`).join('\n')}
${rivers}
${transitThumbnail}
${towns.map(t => `<circle cx="${t.anchor[0]}" cy="${t.anchor[1]}" r="${t.radius}" fill="#79603a" fill-opacity=".6"/>`).join('\n')}
</svg>\n`;
const manifest = { id, title, sources: { states: sourceStates, towns: sourceTowns, rivers: riverSource, ...transitSources }, referenceRivers: riverNames, riverMouths,
  transit: { lines: transitGroups.map(({ name, color }) => ({ name, color })), stations: { subway: subwayStops.length, commuterRail: railStations.length, minScreenScale: stationDetailScale },
    note: 'Official MBTA colors. Subway is the Red (with Mattapan), Orange, Blue and Green lines; the Silver Line and seasonal/special-event rail are omitted. Lines are simplified to .1 SVG unit; subway stops and commuter rail stations are separate nodes.' },
  projection: 'Local equirectangular, standard parallel 42.2° N', geographicBounds: extent, viewBox, wrapping: false,
  note, stats: { playable: towns.length, contextStates: land.length, arcs: topo.arcs.length, svgBytes: Buffer.byteLength(svg) },
  regions: Object.fromEntries(towns.map(t => [t.code, { name: t.name, playable: true, coordinates: t.coordinates,
    anchor: t.anchor, radius: t.radius, focusBox: t.focusBox }])),
};
for (const [suffix, content] of [
  ['svg', svg], ['thumbnail.svg', thumbnail], ['manifest.json', JSON.stringify(manifest, null, 2) + '\n'],
  ['countries.json', JSON.stringify(towns.map(t => ({ code: t.code, name: t.name, microstate: false })), null, 2) + '\n'],
]) await writeFile(new URL(`assets/maps/${id}.${suffix}`, root), content);
console.log(id, manifest.stats);
