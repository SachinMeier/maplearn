// Regenerate the atlas menu artwork from the same playable map geometry.
// Keep specialized city, river, water and neighborhood illustrations intact.
import { readFile, writeFile } from 'node:fs/promises';
import { maps } from '../maps.js';
import { atlasColor } from '../atlas-style.js';
import { simplifyPath } from './generate-thumbnails.mjs';
const root = new URL('../', import.meta.url);
for (const map of maps.filter(map => map.id === 'world' || map.category === 'continents' || ['us-states', 'french-departments', 'indian-states', 'chinese-provinces'].includes(map.id))) {
  const source = await readFile(new URL(map.svg, root), 'utf8');
  const waterSource = map.atlasWater ? await readFile(new URL(map.atlasWater, root), 'utf8') : '';
  const mainland = [];
  const viewBox = source.match(/viewBox="([^"]+)"/)[1];
  const tolerance = Math.max(...viewBox.split(' ').map(Number).slice(2)) / 1800;
  let defs = '', shapes = '', index = 0;
  for (const [, attributes, body] of source.matchAll(/<g\b([^>]*data-country="[^"]+"[^>]*)>([\s\S]*?)<\/g>/g)) {
    const code = attributes.match(/data-country="([^"]+)"/)[1];
    for (const [, raw] of body.matchAll(/<path class="region-fill"[^>]* d="([^"]+)"/g)) {
      const id = `p${index++}`;
      if (map.id === 'french-departments' && code.length === 2) mainland.push(id);
      const d = simplifyPath(raw, tolerance);
      defs += `<path id="${id}" d="${d}" vector-effect="non-scaling-stroke"/><clipPath id="c${id}"><use href="#${id}"/></clipPath>`;
      shapes += `<use href="#${id}" fill="#f6f0db"/><use href="#${id}" fill="none" stroke="${atlasColor(code, map.id)}" stroke-width="3.8" clip-path="url(#c${id})"/>`;
    }
  }
  if (!index) throw new Error(`No region shapes found for ${map.id}`);
  const borders = [...source.matchAll(/<path class="border-mesh"[^>]* d="([^"]+)"/g)].map(([, d]) => `<path d="${simplifyPath(d, tolerance)}" fill="none" stroke="#26332d" stroke-width=".45" vector-effect="non-scaling-stroke"/>`).join('');
  let referenceWater = [...(source + waterSource).matchAll(/<path\b[^>]*(?:class="reference-(?:river|lake)"|data-river=")[^>]*\/>/g)].map(([path]) => {
    if (!path.includes('class=')) path = path.replace('<path ', '<path class="reference-river" ');
    return path.replace(/d="([^"]+)"/, (_, d) => `d="${simplifyPath(d, tolerance)}"`);
  }).join('');
  if (mainland.length) {
    defs += `<clipPath id="atlas-mainland">${mainland.map(id => `<use href="#${id}"/>`).join('')}</clipPath>`;
    referenceWater = `<g clip-path="url(#atlas-mainland)">${referenceWater}</g>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill-rule="evenodd" clip-rule="evenodd" stroke-linejoin="round"><style>.reference-river{fill:none;stroke:#4c8ea8;stroke-width:1.1;vector-effect:non-scaling-stroke}.reference-lake{fill:#c8dfe2;stroke:#4c8ea8;stroke-width:.4;vector-effect:non-scaling-stroke}</style><defs>${defs}</defs>${shapes}${referenceWater}${borders}</svg>\n`;
  await writeFile(new URL(`assets/maps/${map.id}.thumbnail.svg`, root), svg);
  console.log(`${map.id}: ${index} shapes`);
}
