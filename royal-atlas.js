// Noninteractive ornament only. Geography, projections and game logic are unchanged.
const NS = 'http://www.w3.org/2000/svg';
const node = (tag, attributes) => {
  const element = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};
function compass(x, y, scale) {
  const g = node('g', { class: 'royal-compass', transform: `translate(${x} ${y}) scale(${scale})`, fill: 'none', stroke: 'currentColor', 'stroke-width': '.8' });
  for (const r of [94, 89, 70]) g.append(node('circle', { cx: 100, cy: 100, r }));
  for (let i = 0; i < 72; i++) {
    const angle = i * 5 * Math.PI / 180, radius = i % 6 ? 83 : 77;
    g.append(node('path', { d: `M${100 + Math.sin(angle) * radius} ${100 + Math.cos(angle) * radius}L${100 + Math.sin(angle) * 89} ${100 + Math.cos(angle) * 89}` }));
  }
  for (let i = 0; i < 8; i++) {
    const ray = node('g', { transform: `rotate(${i * 45} 100 100)` });
    ray.append(node('path', { d: 'M100 30L111 100H100Z', fill: 'currentColor' }), node('path', { d: 'M100 30L89 100H100Z' }));
    g.append(ray);
  }
  g.append(node('circle', { cx: 100, cy: 100, r: 7, fill: 'currentColor' }));
  return g;
}
export function decorateAtlas(svg, id, scope) {
  const world = id === 'world' || (id === 'cities' && scope === 'world');
  const us = id === 'cities' && scope === 'us';
  const rivers = id === 'europe-rivers';
  if (!world && !us && !rivers) return;
  const art = node('g', { class: 'royal-map-art', 'aria-hidden': 'true', 'pointer-events': 'none' });
  if (world) {
    art.append(node('image', { href: './assets/royal/carrack.png', x: 150, y: 1560, width: 610, height: 420, class: 'royal-ship' }), compass(2250, 1810, 1.15));
    // Rhumb lines stay in this open Pacific area, away from geographic detail.
    const lines = node('g', { class: 'royal-rhumb' });
    for (const [x, y] of [[150,1450],[780,1450],[200,2030],[800,2030]]) lines.append(node('path', { d: `M455 1770L${x} ${y}` }));
    art.prepend(lines);
  } else if (rivers) {
    // Open Atlantic only: keep ornaments clear of every river and its tap target.
    art.append(compass(-70, 355, .62), node('image', {
      href: './assets/royal/carrack.png', x: -150, y: 665, width: 265, height: 177, class: 'royal-ship',
    }));
  } else {
    art.append(node('image', { href: './assets/royal/carrack.png', x: 958, y: 469, width: 208, height: 140, class: 'royal-ship' }), compass(8, 55, .59));
  }
  svg.append(art);
  return art;
}
