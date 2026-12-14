// Shared fitted projection for the U.S. States land and its reference water.
const round = n => +n.toFixed(3);
const polygons = geometry => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
const points = features => features.flatMap(f => polygons(f.geometry).flat(2));
const bounds = ps => {
  const b = ps.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  return [b[0], b[1], b[2] - b[0], b[3] - b[1]];
};
// Spherical Albers equal-area; each inset has its own central meridian/parallels.
export function albers(center, parallels) {
  const rad = Math.PI / 180;
  const n = (Math.sin(parallels[0] * rad) + Math.sin(parallels[1] * rad)) / 2;
  const c = Math.cos(parallels[0] * rad) ** 2 + 2 * n * Math.sin(parallels[0] * rad);
  return ([longitude, latitude]) => {
    let delta = longitude - center;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    const r = Math.sqrt(c - 2 * n * Math.sin(latitude * rad)) / n;
    return [r * Math.sin(n * delta * rad), r * Math.cos(n * delta * rad)];
  };
}
export function fit(features, project, frame) {
  const b = bounds(points(features).map(project));
  const scale = Math.min(frame[2] / b[2], frame[3] / b[3]);
  return p => {
    const xy = project(p);
    return [frame[0] + (frame[2] - b[2] * scale) / 2 + (xy[0] - b[0]) * scale,
      frame[1] + (frame[3] - b[3] * scale) / 2 + (xy[1] - b[1]) * scale].map(round);
  };
}
