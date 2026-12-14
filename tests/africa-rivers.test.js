import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { africaRivers, auditRivers, distance } from '../scripts/africa-water.mjs';
import { project } from '../scripts/projection.mjs';
const read = name => readFileSync(new URL(`../${name}`,import.meta.url),'utf8');
const svg=read('assets/maps/africa.svg'),world=read('assets/maps/world.svg');
const manifest=JSON.parse(read('assets/maps/africa.manifest.json'));
const lines=d=>[...d.matchAll(/M([^MZ]+)/g)].map(m=>m[1].split('L').map(p=>p.split(',').map(Number)));
const riverPaths=new Map([...svg.matchAll(/data-river="([^"]+)" d="([^"]+)"/g)].map(m=>[m[1],m[2]]));
const rivers=africaRivers.map(([name,ids,headwater,outlets,receiver])=>({name,ids,headwater:headwater&&project(headwater),outlets:outlets.map(project),receiver,lines:lines(riverPaths.get(name))}));
// Reconstruct exteriors and island holes from the rendered SVG winding.
const signedArea=ring=>ring.reduce((sum,p,i)=>{
  const q=ring[(i+1)%ring.length];
  return sum+p[0]*q[1]-q[0]*p[1];
},0)/2;
const lakes=[...svg.matchAll(/data-lake="([^"]+)" d="([^"]+)"/g)].map(m=>{
  const polygons=[];
  for(const ring of lines(m[2])) {
    if(signedArea(ring)>0) polygons.push([ring]);
    else {assert(polygons.length);polygons.at(-1).push(ring);}
  }
  return {name:m[1],polygons};
});
const coast=[...world.matchAll(/data-border-owners="[A-Z]{2}" d="([^"]+)"/g)].flatMap(m=>lines(m[1]));

test('all 31 rendered African rivers form continuous systems with valid outlets',()=>{
  assert.equal(rivers.length,31);
  assert.deepEqual([...riverPaths.keys()],africaRivers.map(r=>r[0]));
  const result=auditRivers(rivers,lakes,coast);
  assert(result.rivers.every(r=>r.components===1&&r.outlets>0));
  assert.deepEqual(result.rivers.map(r=>[r.name,r.outlets,r.receiver]),manifest.referenceWater.audit.rivers.map(r=>[r.name,r.outlets,r.receiver]));
});

test('audit rejects a missing reach, a disconnected snippet and a mouth left on land',()=>{
  const copy=()=>structuredClone(rivers);
  let broken=copy();
  let congo=broken.find(r=>r.name==='Congo');
  const line=congo.lines.find(l=>l.length>300);
  const index=congo.lines.indexOf(line),mid=Math.floor(line.length/2);
  congo.lines.splice(index,1,line.slice(0,mid-10),line.slice(mid+10));
  assert.throws(()=>auditRivers(broken,lakes,coast),/Congo:.*disconnected/);
  broken=copy();
  broken.find(r=>r.name==='Niger').lines.push([project([10,20]),project([11,21])]);
  assert.throws(()=>auditRivers(broken,lakes,coast),/Niger:.*disconnected/);
  broken=copy();
  const mouth=broken.find(r=>r.name==='Ruvuma');
  mouth.lines[0].splice(-15);
  assert.throws(()=>auditRivers(broken,lakes,coast),/Ruvuma: dangling endpoint/);
});

test('full upstream courses and lake centerlines survive generation; repairs are bounded and documented',()=>{
  const source=JSON.parse(gunzipSync(readFileSync(new URL('../assets/maps/sources/ne_10m_rivers_lake_centerlines.v5.1.2.geojson.gz',import.meta.url))));
  for(const river of rivers) {
    const actual=new Set(river.lines.flat().map(p=>p.map(v=>+v.toFixed(6)).join(',')));
    let selected=source.features.filter(f=>river.ids.includes(f.properties.rivernum)).flatMap(f=>f.geometry.coordinates);
    if(river.name==='Chari') selected=selected.filter(l=>distance(l.at(-1),[14.184988,12.447211])>1e-6);
    for(const p of selected.flat()) assert(actual.has(project(p).map(v=>+v.toFixed(6)).join(',')),`${river.name}: lost source vertex ${p}`);
  }
  const repairs=manifest.referenceWater.audit.repairs;
  assert(repairs.length>20,'Known Natural Earth seams are corrected');
  assert.equal(repairs.filter(r=>r.kind==='generalized inter-reservoir connection').length,1);
  for(const r of repairs) assert(distance(r.from,r.to)<(r.kind==='generalized inter-reservoir connection'?.6:r.river==='Shire'?.25:.15),`${r.river}: excessive repair`);
  for(const source of manifest.referenceWater.sources) {
    const raw=gunzipSync(readFileSync(new URL(`../${source.file}`,import.meta.url)));
    assert.equal(createHash('sha256').update(raw).digest('hex'),source.sha256);
  }
});

test('rivers overlay borders, preserve country geometry and remain noninteractive',()=>{
  assert(svg.indexOf('class="reference-water"')>svg.indexOf('class="borders"'));
  assert(svg.includes('class="reference-water" aria-hidden="true" pointer-events="none"'));
  assert(!svg.includes('data-wrap-width'));
  assert.equal(manifest.projection,'Miller cylindrical');
  assert.equal(Object.keys(manifest.countries).length,58);
  for(const name of ['Lake Victoria','Lake Albert','Lake Kyoga','Lake Chad','Lake Turkana','Lake Xau','Lake Volta','Lake Nasser']) assert(lakes.some(l=>l.name===name));
  // Fingerprint the pre-change Africa country fills, including island crops.
  const land=[...svg.matchAll(/<path class="region-fill" d="([^"]+)"/g)].map(m=>m[1]).join('\n');
  assert.equal(createHash('sha256').update(land).digest('hex'),'900250aeaa07923c890b2b0109e19b08fa5340982fa4774a0731565312464a9e');
});

test('Nile Delta canal route reconnects to the river at both ends without inland dead ends', async()=>{
  const { auditNileDelta, deltaLoopSources, deltaLoopJunction } = await import('../scripts/nile-delta.mjs');
  const canals=[...svg.matchAll(/data-canal="([^"]+)" data-osm-way="(\d+)"[^>]* d="([^"]+)"/g)]
    .map(m=>({name:m[1],osmWay:+m[2],line:lines(m[3])[0]}));
  const nile=rivers.find(r=>r.name==='Nile').lines;
  assert.equal(canals.length,11);
  assert.equal(new Set(canals.map(c=>c.name)).size,3);
  assert.equal(auditNileDelta(canals,nile).danglingEndpoints,0);
  const source=JSON.parse(gunzipSync(readFileSync(new URL('../assets/maps/sources/osm-africa-delta-canals.geojson.gz',import.meta.url))));
  for(const f of source.features.filter(f=>deltaLoopSources.includes(f.properties.osm_way_id))) {
    const c=canals.find(c=>c.osmWay===f.properties.osm_way_id);
    const vertices=new Set(c.line.map(p=>p.map(n=>+n.toFixed(6)).join(',')));
    const coordinates=f.properties.osm_way_id===700737598
      ? f.geometry.coordinates.slice(0,f.geometry.coordinates.findIndex(p=>distance(p,deltaLoopJunction)<1e-8)+1)
      : f.geometry.coordinates;
    for(const p of coordinates) assert(vertices.has(project(p).map(n=>+n.toFixed(6)).join(',')));
  }
  assert(manifest.referenceWater.sources.some(s=>s.attribution==='© OpenStreetMap contributors'&&s.license==='ODbL 1.0'));
  assert(svg.includes('Nile Delta canals: © OpenStreetMap contributors'));
  assert(manifest.referenceWater.audit.delta.repairs.every(r=>distance(r.from,r.to)<.08));
  const detached=structuredClone(canals);
  detached.push({name:'fragment',line:[[2110,980],[2111,981]]});
  assert.throws(()=>auditNileDelta(detached,nile),/Detached/);
  const broken=structuredClone(canals);
  broken.find(c=>c.osmWay===98214389).line.splice(-10);
  assert.throws(()=>auditNileDelta(broken,nile),/dangling endpoint/);
  const deadEnd=structuredClone(canals);
  deadEnd.push({name:'inland branch',line:[nile[0][0],project([31,31.2])]});
  assert.throws(()=>auditNileDelta(deadEnd,nile),/dangling endpoint/);
});
