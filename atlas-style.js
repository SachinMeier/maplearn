import { atlasColorTables } from './atlas-colors.js';
// Traditional atlas boundary tints. Geometry, hit targets and projection stay intact.
const NS = 'http://www.w3.org/2000/svg';
export { atlasColors } from './atlas-colors.js';
export function atlasColor(code, mapId = 'world') {
  const color = atlasColorTables[mapId]?.[code];
  if (!color) throw new Error(`Missing atlas color: ${mapId}/${code}`);
  return color;
}
function node(name, attributes) {
  const element = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}
export const atlasWaterStyle = `.atlas-river{fill:none;stroke:#4c8ea8;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}.atlas-lake{fill:#c8dfe2;stroke:#4c8ea8;stroke-width:.55;vector-effect:non-scaling-stroke;pointer-events:none}`;
export function styleAtlasWater(svg) {
  // Class-only rules also apply inside the neighboring worlds' <use> trees.
  const style = node('style', { 'data-atlas-water-style': '' });
  style.textContent = atlasWaterStyle;
  svg.append(style);
  svg.querySelectorAll('.reference-river, .rivers path[data-river]').forEach(path => path.classList.add('atlas-river'));
  svg.querySelectorAll('.reference-lake').forEach(path => path.classList.add('atlas-lake'));
  // Blue water sits above tinted fills, below the finer black boundary core.
  // On coincident courses its wider stroke leaves visible blue shoulders.
  const border = [...svg.children].find(layer => layer.matches('.borders, .border-mesh, .cities-borders, .cities-coast'));
  if (border) {
    for (const layer of [...svg.children].filter(layer => layer.matches('.reference-water, .rivers, .reference-river, .reference-lake'))) {
      svg.insertBefore(layer, border);
    }
  }
}
export function styleAtlas(svg, mapId = 'world') {
  // Water and river quizzes retain their semantic colors.
  if (svg.matches('.water-map, .river-map')) return;
  svg.classList.add('atlas-map');
  styleAtlasWater(svg);
  const defs = node('defs', { 'data-atlas-defs': '' });
  svg.prepend(defs);
  let index = 0;
  for (const region of svg.querySelectorAll('[data-country]')) {
    const paths = region.querySelectorAll('path.region-fill');
    if (!paths.length) continue;
    const color = atlasColor(region.dataset.country, mapId);
    region.style.setProperty('--solved', color);
    region.dataset.solvedTitleColor = '#172a2f';
    for (const path of paths) {
      const id = `atlas-geometry-${++index}`;
      // A neutral definition lets the same outline supply both a clip and a
      // colored stroke without inheriting the playable path's fill/stroke CSS.
      const geometry = node('path', { id, d: path.getAttribute('d'), 'fill-rule': 'evenodd', 'clip-rule': 'evenodd', 'vector-effect': 'non-scaling-stroke' });
      const clip = node('clipPath', { id: `${id}-clip`, clipPathUnits: 'userSpaceOnUse' });
      clip.append(node('use', { href: `#${id}` }));
      defs.append(geometry, clip);
      const edge = node('use', { href: `#${id}`, class: 'atlas-edge', fill: 'none',
        stroke: color, 'stroke-width': 7,
        'vector-effect': 'non-scaling-stroke', 'clip-path': `url(#${id}-clip)`,
        'pointer-events': 'none', 'aria-hidden': 'true' });
      if (path.hasAttribute('transform')) edge.setAttribute('transform', path.getAttribute('transform'));
      path.after(edge);
    }
  }
}
