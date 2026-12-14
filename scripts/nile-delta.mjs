// Secondary detail for Africa: real irrigation canals, not invented Nile mouths.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readReferenceSource } from './reference-water.mjs';
import { distance, nearest } from './africa-water.mjs';

// The selected named trunks feed smaller irrigation channels at these points.
// They are not river mouths and must not be extended across land to the sea.
export const deltaIrrigationTerminals = [
  ['Tereet Al-Qased', [30.93604, 31.07546]],
  ['Canal Bahr-Basandilah', [31.52629, 31.40552]],
  ['Canal Bahr-Hafir-Shahabuddin', [31.3638, 31.4077]],
  ['El Bahr el Saidi', [30.76874, 31.36553]],
];

export async function nileDelta(project, nile) {
  const source = JSON.parse(await readFile(new URL('../assets/maps/sources/osm-africa-delta-canals.source.json', import.meta.url)));
  const data = await readReferenceSource(source.file, source.sha256);
  const canals = data.features.map(f => ({ name: f.properties.name, osmWay: f.properties.osm_way_id,
    line: f.geometry.coordinates.map(project) }));
  const terminals = deltaIrrigationTerminals.map(([name, point]) => ({ name, point: project(point) }));
  const repairs = [];
  for (const canal of canals) for (const end of [0, 1]) {
    const p = end === 0 ? canal.line[0] : canal.line.at(-1);
    if (terminals.some(t => t.name === canal.name && distance(p, t.point) < .00002)) continue;
    const target = nearest(p, [...nile, ...canals.filter(c => c !== canal).map(c => c.line)]);
    assert(target.distance < .08, `${canal.name}: disconnected canal endpoint`);
    if (target.distance < .0000001) continue;
    if (end === 0) canal.line.unshift(target.point); else canal.line.push(target.point);
    repairs.push({ osmWay: canal.osmWay, from: p, to: target.point });
  }
  const audit = auditNileDelta(canals, nile, terminals);
  return { canals, source, audit: { ...audit, repairs, terminals,
    note: 'Seven irrigation canals connected to the Nile. Four named trunk tips continue into smaller irrigation networks, not the Mediterranean.' } };
}

export function auditNileDelta(canals, nile, terminals, tolerance = .00002) {
  const parents = Array.from({ length: canals.length + 1 }, (_, i) => i);
  const find = i => parents[i] === i ? i : (parents[i] = find(parents[i]));
  const join = (a, b) => { parents[find(a)] = find(b); };
  const root = canals.length;
  for (let i = 0; i < canals.length; i++) {
    const a = canals[i].line;
    if ([a[0], a.at(-1)].some(p => nearest(p, nile).distance <= tolerance)) join(i, root);
    for (let j = 0; j < i; j++) {
      const b = canals[j].line;
      if ([a[0], a.at(-1)].some(p => nearest(p, [b]).distance <= tolerance) ||
          [b[0], b.at(-1)].some(p => nearest(p, [a]).distance <= tolerance)) join(i, j);
    }
  }
  assert(canals.every((_, i) => find(i) === find(root)), 'Detached Nile Delta canal fragment');
  let irrigationTerminals = 0;
  for (const canal of canals) for (const p of [canal.line[0], canal.line.at(-1)]) {
    if (terminals.some(t => t.name === canal.name && distance(t.point, p) <= tolerance)) { irrigationTerminals++; continue; }
    assert(nearest(p, [...nile, ...canals.filter(c => c !== canal).map(c => c.line)]).distance <= tolerance,
      `${canal.name}: unexplained dangling endpoint`);
  }
  assert.equal(irrigationTerminals, terminals.length);
  return { names: [...new Set(canals.map(c => c.name))], ways: canals.length, connectedToNile: true, irrigationTerminals };
}
