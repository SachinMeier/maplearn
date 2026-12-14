// Mouse hover highlight, drawn on its own compositor layer above the map.
//
// Restyling a region inside a large map SVG (a CSS :hover filter, say) makes
// the browser re-rasterize every map tile under that region, and each tile
// redraws every path whose bounds reach it, including world-spanning border
// meshes. On the big maps that lagged each hover. Instead, this copies only the
// hovered region's shapes into a small overlay SVG and fills them with a gray
// that `mix-blend-mode: color-dodge` (see styles.css) turns into a brightness
// boost of whatever is beneath: the live fill, borders, and titles. The map
// itself never repaints, and solved or revealed colors need no syncing.
const NS = 'http://www.w3.org/2000/svg';
const SHAPES = 'path, circle, ellipse, rect, line, polyline, polygon';
const GEOMETRY = ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'points'];
const STROKE = ['stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'vector-effect'];
const painted = (paint, opacity) => paint !== 'none' && paint !== 'transparent'
  && !/^rgba\(.*,\s*0\)$/.test(paint) && Number(opacity) > 0;

export class HoverHighlight {
  constructor(svg, wrapping) {
    this.svg = svg;
    this.wrapping = wrapping;
    this.layer = document.createElement('div');
    this.layer.className = 'hover-highlight';
    this.layer.setAttribute('aria-hidden', 'true');
    this.overlay = document.createElementNS(NS, 'svg');
    this.group = document.createElementNS(NS, 'g');
    this.overlay.append(this.group);
    this.layer.append(this.overlay);
    svg.after(this.layer);
    this.key = null;
    this.point = null;
  }
  sync(viewBox) { this.overlay.setAttribute('viewBox', viewBox); }
  // Mouse only: touch has no hover, and a held button means a drag.
  pointer(event) {
    if (event.pointerType !== 'mouse') return;
    if (event.buttons) { this.point = null; this.clear(); return; }
    this.point = { x: event.clientX, y: event.clientY };
    this.target(event.target);
  }
  // The camera moved under a resting mouse (wheel zoom): hit-test again.
  rehit() { if (this.point) this.target(document.elementFromPoint(this.point.x, this.point.y)); }
  leave() { this.point = null; this.clear(); }
  target(element) {
    const node = element?.closest?.('[data-wrap-country], [data-country]');
    const region = !node || !this.svg.contains(node) ? null
      : this.wrapping ? this.wrapping.region(node) : node;
    if (!region) { this.clear(); return; }
    // A neighboring world copy is the source region translated by whole worlds.
    const offset = Number(node.closest('[data-wrap-offset]')?.dataset.wrapOffset ?? 0) * (this.wrapping?.width ?? 0);
    const key = `${region.dataset.country} ${offset}`;
    if (key === this.key) return;
    this.clear();
    this.key = key;
    this.group.setAttribute('transform', `translate(${offset} 0)`);
    const root = this.svg.getScreenCTM()?.inverse();
    for (const shape of region.querySelectorAll(SHAPES)) {
      const style = getComputedStyle(shape);
      if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) continue;
      const fill = painted(style.fill, style.fillOpacity);
      const stroke = painted(style.stroke, style.strokeOpacity) && parseFloat(style.strokeWidth) > 0;
      if (!fill && !stroke) continue;
      const copy = document.createElementNS(NS, shape.localName);
      for (const name of GEOMETRY) if (shape.hasAttribute(name)) copy.setAttribute(name, shape.getAttribute(name));
      copy.setAttribute('fill', fill ? 'currentColor' : 'none');
      copy.setAttribute('fill-rule', style.fillRule);
      if (stroke) {
        copy.setAttribute('stroke', 'currentColor');
        for (const name of STROKE) copy.setAttribute(name, style.getPropertyValue(name));
      } else {
        // Black is neutral under color-dodge. This edge keeps anti-aliased
        // pixels, half water or a neighbor, from brightening into a halo
        // outside the border line, which the old in-map filter never touched.
        copy.setAttribute('stroke', '#000');
        copy.setAttribute('stroke-width', '1.5');
        copy.setAttribute('stroke-linejoin', 'round');
        copy.setAttribute('vector-effect', 'non-scaling-stroke');
      }
      const matrix = root && shape.getScreenCTM() && root.multiply(shape.getScreenCTM());
      if (matrix) copy.setAttribute('transform', `matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
      this.group.append(copy);
    }
  }
  clear() {
    if (this.key === null) return;
    this.key = null;
    this.group.replaceChildren();
  }
  destroy() { this.layer.remove(); }
}
