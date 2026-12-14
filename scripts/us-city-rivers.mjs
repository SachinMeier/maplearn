import assert from 'node:assert/strict';
import { riverLines, landLineClipper } from './reference-water.mjs';

// Select whole named courses, including their lake centerlines and named
// headwaters. Natural Earth's IDs disambiguate namesakes (and its Snake
// segments, which are incorrectly named Columbia). Scale rank alone omits
// useful city landmarks such as the Delaware, James and Illinois.
export const usCityRivers = [
  ['Mississippi', [3, 156]], ['Missouri', [8, 7], ['Madison']],
  ['Ohio', [92]], ['Allegheny', [80]], ['Monongahela', [709]],
  ['Arkansas', [131]], ['Red River of the South', [414, 440], ['Red', 'Prairie Dog Town Fork Red']],
  ['Tennessee', [169, 185], ['Holston']], ['Cumberland', [705]],
  ['Illinois', [903]], ['Wabash', [327]], ['Wisconsin', [397]], ['Minnesota', [569]],
  ['Platte', [603, 398, 708], ['North Platte', 'South Platte']], ['Kansas', [937]],
  ['Yellowstone', [396]], ['Red River of the North', [409], ['Red']],
  ['Columbia', [64]], ['Snake', [103]], ['Willamette', [333]],
  ['Colorado', [163]], ['Green', [413]], ['San Juan', [651]], ['Gila', [334]],
  ['Rio Grande', [110], ['Río Grande']], ['Pecos', [415]],
  ['Sacramento', [167]], ['San Joaquin', [249]], ['Feather', [650]],
  ['Klamath', [172]], ['Rogue', [564]],
  ['Brazos', [345, 321], ['Double Mountain Fork Brazos']], ['Sabine', [706]],
  ['Hudson', [326]], ['Mohawk', [793]], ['Delaware', [791]],
  ['Susquehanna', [439]], ['Potomac', [370, 325], ['South Branch Potomac']],
  ['James', [789, 78900], ['Cowpasture']], ['Connecticut', [524]], ['Merrimack', [792]],
  ['St. Lawrence', [23]], ['Niagara', [88]],
  ['Savannah', [254, 252, 253], ['Tugaloo', 'Chattooga']],
  ['Chattahoochee–Apalachicola', [250], ['Chattahoochee', 'Apalachicola']],
  ['Alabama–Coosa', [251], ['Alabama', 'Coosa', 'Mobile']],
  ['Tombigbee', [710]], ['Pearl', [528]], ['St. Johns', [686], ['St Johns']],
  ['Yukon', [53]], ['Tanana', [238]], ['Kuskokwim', [234, 235], ['North Fork Kuskokwim']],
  ['Susitna', [237]], ['Copper', [236]],
];

const distance2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
const closest = (p, a, b) => {
  const length = distance2(a, b);
  const t = length ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length)) : 0;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
};

// Close the small digitization gaps between river/lake reaches, and at
// tributary junctions. Insert the shared point into BOTH lines so the output
// is connected geometrically, not just considered nearby by a graph search.
export function connectRiverLines(lines, reach = .012) {
  lines = lines.map(line => line.map(p => [...p]));
  const ends = lines.flatMap((line, i) => [0, line.length - 1].map(j => ({ i, j, p: line[j] })));
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
    if (ends[i].i !== ends[j].i && distance2(ends[i].p, ends[j].p) <= reach ** 2) {
      ends[j].p = ends[i].p;
      lines[ends[j].i][ends[j].j] = ends[i].p;
    }
  }
  // Work with line references: inserting a junction changes endpoint indices.
  for (const line of lines) for (const end of [0, -1]) {
    const p = line.at(end);
    let best = null, d = reach ** 2;
    for (const other of lines) if (other !== line) for (let j = 1; j < other.length; j++) {
      const q = closest(p, other[j - 1], other[j]), next = distance2(p, q);
      if (next < d) { d = next; best = { other, j, q }; }
    }
    if (best && d > 1e-20) {
      const { other, j, q } = best;
      // Move all endpoints sharing this junction together.
      for (const candidate of lines) for (const k of [0, candidate.length - 1])
        if (distance2(candidate[k], p) < 1e-20) candidate[k] = q;
      other.splice(j, 0, q);
    }
  }
  return lines;
}

// Trim international reaches at their first/last intersection with the US.
// Keep every original bend between those points. Repeated clipping along
// differently generalized state and river borders creates tiny missing runs.
export function trimRiverToBoundary(line, clip) {
  const path = clip([line]);
  if (!path) return [];
  const points = [...path.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(m => [+m[1], +m[2]]);
  const segmentAt = p => {
    let index = 0, distance = Infinity;
    for (let i = 1; i < line.length; i++) {
      const d = distance2(p, closest(p, line[i - 1], line[i]));
      if (d < distance) { distance = d; index = i - 1; }
    }
    return index;
  };
  const start = points[0], end = points.at(-1);
  return [start, ...line.slice(segmentAt(start) + 1, segmentAt(end) + 1), end];
}

export function selectUSCityRivers(features) {
  const courses = usCityRivers.map(([name, ids, aliases = []]) => {
    const source = features.filter(f => ids.includes(f.properties.rivernum));
    for (const id of ids) assert(source.some(f => f.properties.rivernum === id), `Missing ${name} reach ${id}`);
    return { name, ids, aliases: [name, ...aliases], lines: source.flatMap(riverLines).filter(line => line.length > 1 && line.some(p => distance2(p, line[0]) > 1e-12)) };
  });
  // This Columbia reach below the Snake confluence is assigned to the Snake
  // in the source. Move it to the Columbia so each named course is complete.
  const snake = courses.find(c => c.name === 'Snake'), columbia = courses.find(c => c.name === 'Columbia');
  const confluenceReach = snake.lines.find(line => distance2(line[0], [-119.052073, 46.223822]) < 1e-12);
  assert(confluenceReach, 'Missing Columbia confluence reach');
  snake.lines = snake.lines.filter(line => line !== confluenceReach);
  columbia.lines.push(confluenceReach);
  const connected = connectRiverLines(courses.flatMap(course => course.lines));
  let offset = 0;
  for (const course of courses) {
    course.lines = connected.slice(offset, offset + course.lines.length);
    offset += course.lines.length;
  }
  return courses;
}

const waterName = name => (name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\b(river|riv|rio)\b/g, '').replace(/[^a-z]/g, '');

// TIGER contains thousands of isolated wide reaches, including rivers absent
// from the line layer. Only carve named polygons that actually intersect a
// selected course. Union each name first, so contiguous tidal reaches remain
// open all the way from the line's mouth to the sea.
export function selectRiverWater(features, courses, union) {
  const selected = [], names = new Set(courses.flatMap(c => c.aliases.map(waterName)));
  const groups = Map.groupBy(features.filter(f => names.has(waterName(f.properties.NAME))), f => waterName(f.properties.NAME));
  for (const [name, features] of groups) {
    const lines = courses.filter(c => c.aliases.some(alias => waterName(alias) === name)).flatMap(c => c.lines);
    const polygons = union(...features.map(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates));
    for (const polygon of polygons) if (landLineClipper([polygon])(lines)) {
      // Quantize union intersections to ~10 cm before another Boolean pass;
      // floating-point slivers otherwise break polygon-clipping's ring walk.
      selected.push(polygon.map(ring => ring.map(p => p.map(n => +n.toFixed(6)))));
    }
  }
  return selected;
}
