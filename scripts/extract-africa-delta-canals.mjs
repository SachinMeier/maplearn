// Input: named canal lines extracted from the pinned Geofabrik Egypt PBF.
// Usage and source checksum: osm-africa-delta-canals.source.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const [input, output] = process.argv.slice(2);
const names = new Set(['Canal Bahr-Shebin', 'Canal El-Baguriyah', 'Canal El-Quddabah',
  'Tereet Al-Qased', 'Canal Bahr-Basandilah', 'Canal Bahr-Hafir-Shahabuddin', 'El Bahr el Saidi']);
const features = JSON.parse(readFileSync(input)).features.flatMap(f => {
  const name = (f.properties.other_tags || '').match(/"name:en"=>"([^"]+)"/)?.[1] || f.properties.name;
  if (!names.has(name)) return [];
  return [{ type: 'Feature', properties: { name, osm_way_id: Number(f.properties.osm_id) },
    geometry: { type: 'LineString', coordinates: f.geometry.coordinates.map(p => p.map(n => +n.toFixed(5))) } }];
});
if (features.length !== 28) throw new Error(`Expected 28 complete canal ways, found ${features.length}`);
const raw = JSON.stringify({ type: 'FeatureCollection', features });
writeFileSync(output, gzipSync(raw));
console.log(createHash('sha256').update(raw).digest('hex'));
