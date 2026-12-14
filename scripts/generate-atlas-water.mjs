// Reuse pinned river snapshots without changing any playable map geometry.
// Clip once at generation time, so lakes/coasts and map crops keep their shape.
import { readFile, writeFile } from 'node:fs/promises';
import { readReferenceSource, riverLines, landLineClipper } from './reference-water.mjs';
import { project, worldWidth } from './projection.mjs';
import { albers, fit } from './fitted-albers.mjs';
import { definitions as europeanRivers } from './europe-river-selection.mjs';
const root = new URL('../', import.meta.url);
const read = file => readFile(new URL(file, root), 'utf8');
const main = await readReferenceSource('assets/maps/sources/ne_10m_rivers_lake_centerlines.v5.1.2.geojson.gz', 'bb854a900ecbd3b408df46d5e16e3e0f974ba55993f9d8b5c26e855273c0905a');
const supplement = await readReferenceSource('assets/maps/sources/ne_10m_rivers_europe.v5.1.2.geojson.gz', '90712202ac46985812e90840df9acd5101599a9c649868d5bc55ee96c2fedd4c');
const stateManifest = JSON.parse(await read('assets/maps/us-states.manifest.json'));
const stateData = await readReferenceSource(stateManifest.source.file, stateManifest.source.sha256);
const states = stateData.features.filter(f => +f.properties.STATE < 60 && f.properties.STUSAB !== 'DC');
const usFrames = [
  { code: 'L48', filter: code => !['AK', 'HI'].includes(code), center: -96, parallels: [29.5, 45.5], frame: [20, 20, 1160, 650], within: ([x, y]) => x >= -126 && x <= -66 && y >= 24 && y <= 50 },
  { code: 'AK', filter: code => code === 'AK', center: -154, parallels: [55, 65], frame: [20, 520, 300, 195], within: ([x, y]) => (x <= -129 || x >= 170) && y >= 50 },
  { code: 'HI', filter: code => code === 'HI', center: -157, parallels: [8, 18], frame: [250, 535, 245, 165], within: ([x, y]) => x >= -161 && x <= -154 && y >= 18 && y <= 23 },
].map(frame => ({ ...frame, project: fit(states.filter(f => frame.filter(f.properties.STUSAB)), albers(frame.center, frame.parallels), frame.frame) }));
const escape = s => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const rings = source => [...source.matchAll(/<path\b[^>]*class="(?:region-fill|context-land)"[^>]* d="([^"]+)"/g)]
  .flatMap(([, d]) => [...d.matchAll(/M([^MZ]+)/g)].map(([, points]) => points.split('L').map(p => p.split(',').map(Number))));
// Split at the date line rather than drawing an artificial cross-world reach.
function projectLines(lines) {
  const result = [];
  for (const line of lines) {
    let current = [];
    for (const point of line.map(project)) {
      if (current.length && Math.abs(point[0] - current.at(-1)[0]) > worldWidth / 2) { result.push(current); current = []; }
      current.push(point);
    }
    result.push(current);
  }
  return result.filter(line => line.length > 1);
}
for (const id of ['world', 'us-states', 'europe', 'africa', 'oceania']) {
  const source = await read(`assets/maps/${id}.svg`);
  const manifest = JSON.parse(await read(`assets/maps/${id}.manifest.json`));
  let selections;
  if (id === 'europe') {
    selections = europeanRivers.map(([, name, aliases]) => ({ name: name.replace(' (upper course)', ''),
      features: [...main.features, ...supplement.features].filter(f => aliases.includes(f.properties.name)) }));
  } else {
    const grouped = new Map();
    for (const feature of main.features.filter(f => f.properties.scalerank <= 5)) {
      const key = feature.properties.rivernum;
      if (!grouped.has(key)) grouped.set(key, { name: feature.properties.name || `River ${key}`, features: [] });
      grouped.get(key).features.push(feature);
    }
    selections = [...grouped.values()];
  }
  const clips = id === 'us-states' ? usFrames.map(frame => {
    const land = [...source.matchAll(/<g data-country="([^"]+)"[^>]*>(.*?)<\/g>/g)]
      .filter(([, code]) => frame.filter(code)).map(([, , content]) => content).join('');
    return { ...frame, clip: landLineClipper([rings(land)]) };
  }) : [{ clip: landLineClipper([rings(source)]) }];
  const paths = [];
  for (const selection of selections) {
    const lines = selection.features.flatMap(riverLines);
    let d = '';
    for (const frame of clips) {
      const projected = id === 'us-states'
        ? lines.filter(line => line.some(frame.within)).map(line => line.map(frame.project))
        : projectLines(lines);
      d += frame.clip(projected);
    }
    if (d) paths.push({ name: selection.name, d });
  }
  if (!paths.length) throw new Error(`No rivers generated for ${id}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${manifest.viewBox.join(' ')}"><g class="reference-water" aria-hidden="true" pointer-events="none">${paths.map(({ name, d }) => `<path class="reference-river" data-river="${escape(name)}" d="${d}"/>`).join('')}</g></svg>\n`;
  await writeFile(new URL(`assets/maps/${id}.atlas-water.svg`, root), svg);
  await writeFile(new URL(`assets/maps/${id}.atlas-water.manifest.json`, root), JSON.stringify({
    id, projection: manifest.projection, viewBox: manifest.viewBox, clippedToLand: true,
    sources: [main.source, ...(id === 'europe' ? [supplement.source] : []), ...(id === 'us-states' ? [stateManifest.source] : [])],
    selection: id === 'europe' ? 'The existing 31 European Rivers quiz selections, in the country map’s Miller projection' : 'Natural Earth scale rank ≤ 5',
    rivers: paths.map(p => p.name), svgBytes: Buffer.byteLength(svg),
  }, null, 2) + '\n');
  console.log(`${id}: ${paths.length} river courses, ${Buffer.byteLength(svg)} bytes`);
}
