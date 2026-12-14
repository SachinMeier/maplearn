// Secondary detail for Africa: real irrigation canals, not invented Nile mouths.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readReferenceSource } from './reference-water.mjs';
import { distance, nearest } from './africa-water.mjs';

// Retain the continuous Bahr Shebin–El Baguriyah–El Quddabah route between
// two Rosetta connections. Omit irrigation-only branches ending on dry land.
export const deltaLoopSources = [700737598, 98214389, 34421947, 34422301,
  700737601, 700737602, 1076618746, 1076618790, 1076618791, 1087874710, 1087874711];
export const deltaLoopJunction = [31.04435, 30.37941];

export async function nileDelta(project, nile) {
  const source = JSON.parse(await readFile(new URL('../assets/maps/sources/osm-africa-delta-canals.source.json', import.meta.url)));
  const data = await readReferenceSource(source.file, source.sha256);
  const canals = data.features.filter(f => deltaLoopSources.includes(f.properties.osm_way_id)).map(f => {
    let coordinates = f.geometry.coordinates;
    // Stop Bahr Shebin at the actual El Baguriyah junction, keeping the full
    // connecting route and excluding its northward irrigation extensions.
    if (f.properties.osm_way_id === 700737598) {
      const junction = coordinates.findIndex(p => distance(p, deltaLoopJunction) < 1e-8);
      assert(junction > 0, 'Missing Bahr Shebin–El Baguriyah source junction');
      coordinates = coordinates.slice(0, junction + 1);
    }
    return { name: f.properties.name, osmWay: f.properties.osm_way_id, line: coordinates.map(project) };
  });
  assert.equal(canals.length, deltaLoopSources.length);
  const repairs = [];
  for (const canal of canals) for (const end of [0, 1]) {
    const p = end === 0 ? canal.line[0] : canal.line.at(-1);
    const riverConnection = (canal.osmWay === 700737598 && end === 0) ||
      (canal.osmWay === 1076618746 && end === 1);
    const target = nearest(p, riverConnection ? nile : [...nile, ...canals.filter(c => c !== canal).map(c => c.line)]);
    assert(target.distance < .08, `${canal.name}: disconnected canal endpoint`);
    if (target.distance < .0000001) continue;
    if (end === 0) canal.line.unshift(target.point); else canal.line.push(target.point);
    repairs.push({ osmWay: canal.osmWay, from: p, to: target.point });
  }
  const audit = auditNileDelta(canals, nile);
  return { canals, source, audit: { ...audit, repairs,
    note: 'Three connected canal reaches form a continuous route between two Rosetta connections. Irrigation-only branches ending inland are omitted; no dangling endpoints are allowed.' } };
}

export function auditNileDelta(canals, nile, tolerance = .00002) {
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
  const nileConnections = [];
  for (const canal of canals) for (const p of [canal.line[0], canal.line.at(-1)]) {
    if (nearest(p, nile).distance <= tolerance && !nileConnections.some(q => distance(p, q) <= tolerance)) nileConnections.push(p);
    assert(nearest(p, [...nile, ...canals.filter(c => c !== canal).map(c => c.line)]).distance <= tolerance,
      `${canal.name}: unexplained dangling endpoint`);
  }
  assert.equal(nileConnections.length, 2, 'Canal route must reconnect to the Nile at both ends');
  return { names: [...new Set(canals.map(c => c.name))], ways: canals.length, connectedToNile: true, nileConnections: nileConnections.length, danglingEndpoints: 0 };
}
