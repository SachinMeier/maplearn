// Shared transit overlay helpers: thin, non-interactive reference lines and
// station nodes whose screen size stays constant at every zoom.

// Douglas–Peucker in SVG units; transit sources trace track far more finely
// than these maps can show.
export function simplifyLine(ps, tolerance) {
  if (ps.length < 3) return ps;
  const keep = new Uint8Array(ps.length); keep[0] = keep[ps.length - 1] = 1;
  const stack = [[0, ps.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop(), [ax, ay] = ps[i], [bx, by] = ps[j];
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
    let max = 0, index = -1;
    for (let k = i + 1; k < j; k++) {
      const d = length ? Math.abs((ps[k][0] - ax) * dy - (ps[k][1] - ay) * dx) / length : Math.hypot(ps[k][0] - ax, ps[k][1] - ay);
      if (d > max) { max = d; index = k; }
    }
    if (max > tolerance) { keep[index] = 1; stack.push([i, index], [index, j]); }
  }
  return ps.filter((_, k) => keep[k]);
}

export const transitLineStyle = '.transit-line{fill:none;stroke-width:1.1;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}';
// Nodes are zero-length round-capped subpaths: a dark ring under a white center.
export const transitStationStyle = '.transit-station{fill:none;stroke-linecap:round;vector-effect:non-scaling-stroke;pointer-events:none}.transit-station-outer{stroke:#2b2b2b;stroke-width:4.4}.transit-station-inner{stroke:#fff;stroke-width:2.6}';
export const stationNodes = points => {
  const d = points.map(([x, y]) => `M${x},${y}h0`).join('');
  return `<path class="transit-station transit-station-outer" d="${d}"/><path class="transit-station transit-station-inner" d="${d}"/>`;
};
