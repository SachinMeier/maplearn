// Complete African river systems from pinned Natural Earth 1:10m data.
// Keep upstream aliases and lake centerlines; never clip rivers at country borders.
import assert from 'node:assert/strict';
import { nileDelta } from './nile-delta.mjs';
import { readFile } from 'node:fs/promises';
import { readReferenceSource, riverLines, referenceStyle } from './reference-water.mjs';

// One source headwater and all downstream outlets for each selected system.
// Coordinates identify source endpoints, not replacements for source geometry.
export const africaRivers = [
  ['Nile', [4, 5, 9, 14, 16, 17, 19, 20], null, [[30.398529,31.443386],[31.844737,31.525336]], 'coast'],
  ['Kagera', [6], [29.593516,-2.984308], [[31.767589,-.935724]], 'Lake Victoria'],
  ['Blue Nile', [67,73,85], [37.178966,11.035753], [[32.488862,15.632595]], 'Nile'],
  ['Atbara', [260,340,731], [39.266368,11.97488], [[33.984793,17.665961]], 'Nile'],
  ['Congo', [37,41,43,45], [26.24928,-11.74285], [[13.18434,-5.8563]], 'coast'],
  ['Kasai', [81], [22.237071,-11.249444], [[16.199718,-3.190362]], 'Congo'],
  ['Ubangi', [60,83,79], [30.371186,2.333075], [[17.749034,-.523289]], 'Congo'],
  ['Niger', [59], [-10.73209,9.08991], [[5.49586,5.14236],[6.73609,4.60794],[6.23634,4.49807],[6.05543,4.41987]], 'coast'],
  ['Benue', [119,137], [13.524181,7.777452], [[6.767263,7.785712]], 'Niger'],
  ['Zambezi', [70], [24.26555,-11.37925], [[36.13437,-18.80755],[36.47014,-18.56105]], 'coast'],
  ['Shire', [71], null, [[35.326182,-17.704034]], 'Zambezi'],
  ['Orange', [98,222], [29.05755,-29.08188], [[16.48707,-28.57293]], 'coast'],
  ['Vaal', [101], [30.134776,-26.383315], [[23.628103,-29.073093]], 'Orange'],
  ['Limpopo', [336,450], [26.43108,-24.98227], [[33.52923,-25.19134]], 'coast'],
  ['Senegal', [118,132], [-12.08825,10.59012], [[-16.54235,15.80573]], 'coast'],
  ['Volta', [175,176], [-5.26317,11.13878], [[.6718,5.76053]], 'coast'],
  ['Gambia', [431], [-12.31481,11.43297], [[-15.3004,13.49494]], 'coast'],
  ['Okavango', [220,221], [16.14503,-12.65415], [[24.739024,-21.264825]], 'Lake Xau'],
  ['Chari', [225,226], [19.732921,7.537706], [[14.516287,12.979763]], 'Lake Chad'],
  ['Logone', [588,500], [13.503429,7.441677], [[15.049001,12.084744]], 'Chari'],
  ['Omo', [297], [37.03183,9.151394], [[36.044932,4.539008]], 'Lake Turkana'],
  ['Jubba', [241,358], [38.77402,6.6048], [[42.63087,-.24464]], 'coast'],
  ['Rufiji', [574], [37.27206,-9.09002], [[39.25253,-7.82326]], 'coast'],
  ['Ruvuma', [301], [35.599213,-10.80698], [[40.436941,-10.474786]], 'coast'],
  ['Tana', [401], [36.703543,-.350112], [[40.512706,-2.525079]], 'coast'],
  ['Ogooué', [647], [13.94475,-3.06007], [[8.92872,-.95965]], 'coast'],
  ['Sanaga', [295,356], [14.66529,6.69843], [[9.81959,3.62787]], 'coast'],
  ['Cuanza', [448], [17.351,-13.53794], [[13.14348,-9.33025]], 'coast'],
  ['Cunene', [388], [16.02166,-13.71974], [[11.76612,-17.25278]], 'coast'],
  ['Mangoky', [298,339], [47.16708,-22.01124], [[43.54225,-21.31577]], 'coast'],
  ['Betsiboka', [478], [47.838634,-19.246433], [[46.474132,-15.953058]], 'coast'],
];
export const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
export function nearest(point, lines) {
  let best = { distance: Infinity };
  for (const line of lines) for (let i=1; i<line.length; i++) {
    const a=line[i-1], b=line[i], dx=b[0]-a[0], dy=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/(dx*dx+dy*dy)||0));
    const p=[a[0]+t*dx,a[1]+t*dy], d=distance(point,p);
    if(d<best.distance) best={distance:d,point:p};
  }
  return best;
}
const rings = f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
function inRing([x,y],ring) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const a=ring[i],b=ring[j];
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
  }
  return inside;
}
export function inWater(p, polygons, tolerance=1e-7) {
  return polygons.some(poly => (inRing(p,poly[0])&&!poly.slice(1).some(r=>inRing(p,r))) || nearest(p,poly).distance<tolerance);
}
const parseLines = d => [...d.matchAll(/M([^MZ]+)/g)].map(m=>m[1].split('L').map(p=>p.split(',').map(Number)));

export async function africaReferenceWater(project, crop, cropLines, path) {
  const riverData=await readReferenceSource('assets/maps/sources/ne_10m_rivers_lake_centerlines.v5.1.2.geojson.gz','bb854a900ecbd3b408df46d5e16e3e0f974ba55993f9d8b5c26e855273c0905a');
  const lakeData=await readReferenceSource('assets/maps/sources/ne_10m_lakes.v5.1.2.geojson.gz','2d036f53dedec578001c5c30c2959ee7d4eebc1306900fa4367c49929ec8f2d9');
  const lakeNames=['Lake Victoria','Lake Albert','Lake Kyoga','Lake Kwania','Lake Edward','Lake Tanganyika','Lake Kivu','Lake Malawi','Lake Turkana','Lake Tana','Lake Chad','Lake Xau','Lake Débo','Lake Nasser','Lake Volta','Kainji Reservoir','Lake Kariba','Lago de Cahora Bassa','Roseires Reservoir','Khashm el Girba Dam','Gariep Dam','Vanderkloof Dam','Vaal Dam','Bloemhof Dam','Masinga Res.','Lac Onangué','Lac Upemba'];
  // Natural Earth's unnamed polygons: Malombe (Shire), a Kyoga arm, Kamburu.
  const unnamed = new Map([[1159113307,'Lake Malombe'],[1159113957,'Lake Kyoga arm'],[1159117521,'Kamburu Reservoir']]);
  const lakes=lakeData.features.filter(f=>lakeNames.includes(f.properties.name)||unnamed.has(f.properties.ne_id)).map(f=>({name:f.properties.name??unnamed.get(f.properties.ne_id),polygons:rings(f).map(p=>p.map(r=>r.map(project)))}));
  const world=await readFile(new URL('../assets/maps/world.svg',import.meta.url),'utf8');
  // Single-owner world edges are coastlines, including tidal estuaries. Match
  // rendered coast geometry exactly instead of stopping just short of land.
  const coast=[...world.matchAll(/data-border-owners="([A-Z]{2})" d="([^"]+)"/g)].flatMap(m=>parseLines(m[2]));
  const repairs=[];
  const rivers=africaRivers.map(([name,ids,headwater,outlets,receiver])=>{
    const selected=riverData.features.filter(f=>ids.includes(f.properties.rivernum));
    for(const id of ids) assert(selected.some(f=>f.properties.rivernum===id),`${name}: missing source ${id}`);
    let geographic=selected.flatMap(riverLines);
    // This secondary Chari distributary ends in an unrepresented floodplain,
    // 49 km short of Lake Chad. Keep the complete Chari–Bamingui main stem.
    if(name==='Chari') geographic=geographic.filter(l=>distance(l.at(-1),[14.184988,12.447211])>1e-6);
    const lines=geographic.map(l=>l.map(project));
    // Natural Earth omits the short inter-reservoir reach here. An explicitly
    // generalized 6.5 km connector joins Masinga's outlet to Kamburu's centerline;
    // this is not surveyed channel geometry and is recorded in the manifest.
    if(name==='Tana') {
      const a=project([37.682221,-.778334]),b=project([37.740245,-.786554]);
      lines.push([a,b]);
      repairs.push({river:name,kind:'generalized inter-reservoir connection',from:a,to:b});
    }
    return {name,ids,lines,headwater:headwater&&project(headwater),outlets:outlets.map(project),receiver,sourceVertices:geographic.reduce((sum,l)=>sum+l.length,0)};
  });
  const lakePolygons=lakes.flatMap(l=>l.polygons);
  function extend(river,line,end,target,kind,maxDistance) {
    const p=end===0?line[0]:line.at(-1);
    assert(target.distance<=maxDistance,`${river.name}: ${kind} exceeds repair limit (${target.distance})`);
    if(target.distance<1e-7) return;
    const q=target.point;
    if(end===0) line.unshift(q); else line.push(q);
    repairs.push({river:river.name,kind,from:p,to:q});
  }
  // Bounded sub-kilometre/low-kilometre cartographic seam repairs. Preserve
  // every original vertex; append connectors instead of simplifying the course.
  for(const river of rivers) for(const line of river.lines) for(const end of [0,1]) {
    const p=end===0?line[0]:line.at(-1);
    if(river.headwater&&distance(p,river.headwater)<.001) continue;
    if(river.outlets.some(o=>distance(p,o)<.001)) continue;
    const target=nearest(p,river.lines.filter(l=>l!==line));
    if(target.distance<=.15) extend(river,line,end,target,'source seam',.15);
    else if(!inWater(p,lakePolygons)) {
      const lake=nearest(p,lakePolygons.flat());
      if(lake.distance<=.1) extend(river,line,end,lake,'lake shore',.1);
    }
  }
  // Match every declared outlet to its specific receiving body; never just
  // assert that the endpoint happens to be near some unrelated water.
  for(const river of rivers) {
    const receiver=rivers.find(r=>r.name===river.receiver);
    const lake=lakes.find(l=>l.name===river.receiver);
    for(const outlet of river.outlets) {
      const line=river.lines.find(l=>[l[0],l.at(-1)].some(p=>distance(p,outlet)<.001));
      assert(line,`${river.name}: missing outlet`);
      const end=distance(line[0],outlet)<.001?0:1;
      const p=end===0?line[0]:line.at(-1);
      if(lake&&inWater(p,lake.polygons)) continue;
      const target=nearest(p,river.receiver==='coast'?coast:receiver?receiver.lines:lake.polygons.flat());
      extend(river,line,end,target,`outlet to ${river.receiver}`,river.name==='Shire'?.25:.15);
    }
  }
  const audit=auditRivers(rivers,lakes,coast);
  const delta=await nileDelta(project, rivers.find(r=>r.name==='Nile').lines);
  const output=[referenceStyle,...lakes.map(l=>`<path class="reference-lake" data-lake="${l.name}" d="${path(crop(l.polygons))}"/>`),...rivers.map(r=>`<path class="reference-river" data-river="${r.name}" d="${cropLines(r.lines)}"/>`), ...delta.canals.map(c=>`<path class="reference-river" data-waterway="canal" data-canal="${c.name}" data-osm-way="${c.osmWay}" style="stroke-width:.85" d="${cropLines([c.line])}"/>`)];
  return {svg:`<g class="reference-water" aria-hidden="true" pointer-events="none"><desc>Nile Delta canals: © OpenStreetMap contributors, ODbL 1.0; https://www.openstreetmap.org/copyright</desc>${output.join('\n')}</g>`,rivers:rivers.map(r=>r.name),lakes:lakes.map(l=>l.name),sources:[riverData.source,lakeData.source,delta.source],audit:{...audit,repairs,delta:delta.audit,selection:'31 major rivers and connected upstream stems. Natural Earth 1:10m; not a length ranking.',notes:['Nile includes Victoria/Albert/White Nile and both Mediterranean branches; Kagera joins through Lake Victoria.','Upstream stems include Lualaba, Uele/Kibali, Bafing, Black Volta, Marico, Genale, Lom, Bamingui, Vina and Mananantanana.','Okavango includes Natural Earth’s seasonal Boteti outflow to Lake Xau; it has no ocean outlet. Lake and river extents are cartographic snapshots, not current flow conditions.','The incomplete secondary Chari floodplain distributary is excluded; the entire Chari–Bamingui main stem is retained.','Tana has one explicitly generalized 6.5 km inter-reservoir connector. All other repairs are bounded small source/coastline alignment corrections.']}};
}

// Check connectivity through river segments AND rendered water bodies. A lake
// is a valid continuous connection; arbitrary proximity on dry land is not.
export function auditRivers(rivers,lakes,coast,tolerance=.00002) {
  const allWater=lakes.flatMap(l=>l.polygons), results=[];
  for(const r of rivers) {
    const parents=r.lines.map((_,i)=>i);
    const find=i=>parents[i]===i?i:(parents[i]=find(parents[i]));
    const join=(a,b)=>{parents[find(a)]=find(b);};
    for(let i=0;i<r.lines.length;i++) for(let j=0;j<i;j++) {
      const a=r.lines[i],b=r.lines[j];
      if([a[0],a.at(-1)].some(p=>nearest(p,[b]).distance<=tolerance)||[b[0],b.at(-1)].some(p=>nearest(p,[a]).distance<=tolerance)) join(i,j);
    }
    for(const lake of lakes) {
      const touching=r.lines.flatMap((line,i)=>line.some(p=>inWater(p,lake.polygons,tolerance))?[i]:[]);
      for(const i of touching.slice(1)) join(touching[0],i);
    }
    const components=new Set(r.lines.map((_,i)=>find(i))).size;
    assert.equal(components,1,`${r.name}: ${components} disconnected river components`);
    let headwaters=0,outlets=0;
    const target=r.receiver==='coast'?coast:rivers.find(other=>other.name===r.receiver)?.lines;
    const lake=lakes.find(l=>l.name===r.receiver);
    for(const line of r.lines) for(const p of [line[0],line.at(-1)]) {
      if(r.headwater&&distance(p,r.headwater)<.001){headwaters++;continue;}
      if(r.outlets.some(o=>distance(p,o)<.25)&&(target?nearest(p,target).distance<=tolerance:inWater(p,lake.polygons,tolerance))){outlets++;continue;}
      if(nearest(p,r.lines.filter(l=>l!==line)).distance<=tolerance||inWater(p,allWater,tolerance)) continue;
      assert.fail(`${r.name}: dangling endpoint ${p.join(',')}`);
    }
    assert.equal(headwaters,r.headwater?1:0,`${r.name}: missing headwater`);
    assert.equal(outlets,r.outlets.length,`${r.name}: missing receiving water`);
    results.push({name:r.name,components,headwaters,outlets,receiver:r.receiver,sourceVertices:r.sourceVertices,segments:r.lines.length});
  }
  return {rivers:results};
}
