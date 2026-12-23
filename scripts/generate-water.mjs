// Offline generation: Natural Earth coastlines + curated, disjoint quiz regions.
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import clipping from 'polygon-clipping';
import polylabel from 'polylabel';
import { topology } from 'topojson-server';
import { mesh } from 'topojson-client';
import { project, worldWidth, worldHeight } from './projection.mjs';
import { bounds } from './hit-areas.mjs';
import { generateWaterThumbnail } from './generate-thumbnails.mjs';

const root = new URL('../', import.meta.url);
const sources = [];
async function source(layer, checksum) {
  const file = `assets/maps/sources/ne_10m_${layer}.v5.1.2.geojson.gz`;
  const raw = gunzipSync(await readFile(new URL(file, root)));
  assert.equal(createHash('sha256').update(raw).digest('hex'), checksum);
  sources.push({ file, sha256: checksum, license: 'Public domain', url: `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_${layer}.geojson` });
  return JSON.parse(raw);
}
const marine = await source('geography_marine_polys', '53f865e8ffa966cdd402145c82c5cd14ee7ce974cd0eb9a3f59f03a4cfd2d66c');
const ocean = await source('ocean', 'f9696a1337c746a0f6c8c13bc60d0f230d2ef8d105198d5657726c8f8e763fc2');
const round = n => +n.toFixed(3);
const polygons = g => g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
// Align the two cylindrical cuts, including the marine source's 179.999897°
// vertices. Otherwise a hairline of the parent ocean leaks along the seam.
const seam = [...marine.features, ...ocean.features].flatMap(f=>polygons(f.geometry).flat(2))
  .filter(p=>Math.abs(p[0])>=179.999).sort((a,b)=>a[1]-b[1]);
for(let i=0;i<seam.length;){let j=i+1;while(j<seam.length&&seam[j][1]-seam[i][1]<=.002)j++;
  const y=(seam[i][1]+seam[j-1][1])/2;
  for(let k=i;k<j;k++){seam[k][0]=Math.sign(seam[k][0])*180;seam[k][1]=y;}i=j;}
const shape = points => [[points.concat([points[0]])]];
const rectangle = (w,s,e,n) => shape([[w,s],[e,s],[e,n],[w,n]]);
const named = (...names) => clipping.union(...names.map(name => {
  const f = marine.features.find(f => f.properties.name === name);
  assert(f, `Missing marine source ${name}`);
  return polygons(f.geometry);
}));
const specs = [];
function sea(code, name, names = [name], extra = {}) { specs.push({code, name, names, ...extra}); }
// Small/nested targets are allocated first, so a click can belong to only one answer.
sea('bering-strait','Bering Strait',[], {mask:rectangle(-170.5,65.4,-167.3,66.35), padded:true});
sea('hormuz','Strait of Hormuz',[], {mask:shape([[55.8,26.2],[56.5,25.9],[57.1,26.3],[57.1,27.3],[55.8,27.3]]), padded:true});
// Natural Earth's strait polygon is only coastal slivers. Its open water falls
// under the Alboran Sea. Instead, span the strait between its classic limits:
// Cape Trafalgar–Cape Spartel (Atlantic) and Europa Point–Punta Almina
// (Mediterranean). Both lines start and end on coastline vertices. The rest of
// the mask runs inland through Spain, including the Bay of Algeciras, and
// through Morocco.
sea('gibraltar','Strait of Gibraltar',[],{padded:true,
  mask:shape([[-6.0368,36.1895],[-5.9272,35.7807],[-5.9,35.72],[-5.6,35.75],[-5.35,35.87],
    [-5.31,35.895],[-5.2831,35.9117],[-5.342,36.1105],[-5.345,36.14],[-5.36,36.3],[-6,36.3]])});
sea('malacca','Strait of Malacca');
sea('magellan','Strait of Magellan',['Estrecho de Magellanes'],{padded:true});
sea('james-bay','James Bay');
// Include the entire detailed inland basin and its connected lagoon under one
// answer. The enclosing mask prevents coastal slivers falling into an ocean.
sea('caspian','Caspian Sea',['Caspian Sea','Garabogaz Bay'], {extension:rectangle(46,35,56,48)});
sea('azov','Sea of Azov');
sea('adriatic','Adriatic Sea',undefined, {
  // Enclose the eastern Adriatic's inlets and island channels inland of the
  // coarse label boundary. The detailed ocean layer preserves the shoreline;
  // both rectangles end inside land or the existing Adriatic sea mask.
  extension:clipping.union(rectangle(13,42,21,47),rectangle(19,40,21,42)),
});
sea('ionian','Ionian Sea');
sea('aegean','Aegean Sea',['Aegean Sea','Sea of Crete']);
sea('english-channel','English Channel');
sea('aden','Gulf of Aden',['Gulf of Aden','Bab el Mandeb']);
// Allocated before the Arabian Sea, whose coarse source limit leaves the
// Makran and Omani shores of the gulf otherwise unassigned.
sea('oman','Gulf of Oman');
sea('arabian','Arabian Sea',['Arabian Sea','Gulf of Kutch']);
sea('bengal','Bay of Bengal');
// The Andaman Sea lies east of the Andaman and Nicobar chain. As its own
// answer it no longer leaves an enclosed pocket of Indian Ocean behind the islands.
sea('andaman','Andaman Sea');
sea('mozambique','Mozambique Channel');
sea('red-sea','Red Sea',['Red Sea','Gulf of Suez','Gulf of Aqaba']);
sea('black-sea','Black Sea',['Black Sea','Sea of Marmara','Bosporus','Dardanelles']);
sea('north-sea','North Sea',['North Sea','Waddenzee','Skagerrak']);
sea('bothnia','Gulf of Bothnia');
sea('finland','Gulf of Finland');
sea('baltic','Baltic Sea',['Baltic Sea','Gulf of Riga','Kattegat','Øresund','Mecklenburger Bucht']);
sea('persian-gulf','Persian Gulf');
sea('thailand','Gulf of Thailand',undefined,{
  // Thai, Cambodian and Vietnamese shores inland of the coarse label limit.
  // The open edge stays on the Ca Mau–Kota Bharu closing line.
  extension:shape([[102.2,6.15],[101.3,6.3],[100.3,7],[99.6,8.5],[99,10.5],[99,13.8],
    [101,14],[102.8,12.8],[104,11.5],[105,10],[105.1,9],[104.75,8.55]]),
});
sea('south-china','South China Sea',['South China Sea','Gulf of Tonkin','Strait of Singapore','Qiongzhou Strait'], {
  // Carry the label mask inland along the mainland and western Borneo.
  // The ocean intersection still supplies every coastline/island; these
  // catchments close bays and coastal slivers without buffering open-sea limits.
  extension:clipping.union(
    shape([[103.85,1.2],[103,2.5],[101.8,4.5],[101,6],[100,7],[99.5,9],
      [99,11],[99,14],[104,15],[107,20],[106,24],[117,24],[117,23],
      [111,18],[105,8],[105,1]]),
    rectangle(108,18.5,111,21.5),
    shape([[108,-1],[111,-1],[112,1],[114,3],[116,5],[116.8,6.7],
      [116.3,7],[114,5],[108,3]]),
    rectangle(103.5,1.1,104.3,1.7),
    rectangle(103,-1.5,105,1)),
});
sea('california','Gulf of California',['Golfo de California']);
sea('mexico','Gulf of Mexico',['Gulf of Mexico','Bahía de Campeche']);
// Karaginskiy Gulf, with Proliv Litke behind Karaginsky Island, opens onto the Bering Sea.
sea('bering-sea','Bering Sea',['Bering Sea','Bristol Bay','Norton Sound','Gulf of Anadyr\'','Karaginskiy Gulf']);
sea('okhotsk','Sea of Okhotsk',['Sea of Okhotsk','Shelikhova Gulf','Gulf of Sakhalin','Uda Bay']);
sea('yellow-sea','Yellow Sea',['Yellow Sea','Bo Hai'], {
  // Both northern arms (Bohai and Korea Bay) form one answer. Enclose their
  // detailed shorelines too, avoiding parent-ocean strips between source masks.
  extension:clipping.union(rectangle(117,37.5,126,41.5),
    shape([[120.8,32.2],[119,33],[118,37],[121,39],[122,38],[121,35],[122,33]])),
});
// Hudson Strait and Ungava Bay are the bay's outlet; alone they would leave an
// Atlantic enclave between Hudson Bay, the Labrador Sea and Davis Strait.
sea('hudson','Hudson Bay',['Hudson Bay','Foxe Basin','Hudson Strait','Ungava Bay']);
sea('japan','Sea of Japan',['Sea of Japan','East Korea Bay','Tatar Strait'], {
  extension:clipping.union(
    // Stay on the Sea of Japan side of Honshu's inland divide.
    shape([[131,34.5],[132,34.7],[134,35.2],[135,35],[136,35.3],
      [137,36.3],[138.6,36.8],[139.6,38],[140.5,39.5],[140.6,41.2],
      [139.5,41.5],[138,40],[136,38],[133,36],[131,35]]),
    shape([[128,37],[129,35.8],[130,36],[131,39],[129,42],[127,41],[127,39]])),
});
sea('east-china','East China Sea',['East China Sea','Taiwan Strait','Hangzhou Bay','Yangtze River','Korea Strait'], {
  extension:clipping.union(
    // Mainland coastal catchment, with the north/south ends inside land.
    shape([[117.4,23.8],[117.4,26],[119,29],[120,32],[121.8,32],
      [123,31.5],[123,29],[121,26],[119,24.5]]),
    // Korea's southern bays belong with the Korea Strait, rather than Pacific.
    shape([[126,34],[126.2,35],[128.5,35.5],[129.6,36],[130,35.5],[128,33.5]])),
});

sea('coral','Coral Sea');
sea('bass','Bass Strait');
sea('tasman','Tasman Sea');
sea('weddell','Weddell Sea',undefined,{
  // The source polygon stops at 71°S. Extend north to the Joinville–Cape
  // Norvegia limit, closing along the Antarctic Peninsula's spine.
  extension:shape([[-57.75,-63.5],[-12.07,-71.3],[-61.07,-71.13],[-64,-70.5],[-65,-69],
    [-66,-68],[-66,-67],[-64.75,-66.5],[-63.75,-66],[-62.75,-65.5],[-62.3,-65],
    [-61.5,-64.7],[-60,-64]]),
});
// The source polygon continues along Marie Byrd Land into the Amundsen Sea.
// End it at Cape Colbeck (158°W).
sea('ross','Ross Sea',[],{mask:clipping.intersection(named('Ross Sea'),
  clipping.union(rectangle(150,-90,180,-60),rectangle(-180,-90,-158,-60)))});
// The White Sea extends south of the Arctic Circle. Enclose its detailed
// shoreline as well as the source label area.
sea('white','White Sea',undefined,{extension:rectangle(31,63,45,67)});
sea('barents','Barents Sea');
sea('norwegian','Norwegian Sea');
sea('baffin','Baffin Bay');
sea('davis','Davis Strait');
sea('labrador','Labrador Sea',['Labrador Sea','Hamilton Inlet']);
sea('st-lawrence','Gulf of St. Lawrence',['Gulf of Saint Lawrence','Saint Lawrence River','Strait of Belle Isle']);
sea('alaska','Gulf of Alaska',['Gulf of Alaska','Cook Inlet','Prince William Sound']);

sea('mediterranean','Mediterranean Sea',['Mediterranean Sea','Alboran Sea','Balearic Sea','Ligurian Sea','Tyrrhenian Sea','Gulf of Sidra','Gulf of Gabès','Golfe du Lion']);
// The connected Maracaibo basin is grouped with the Caribbean, not a separate
// lake question. Its source polygon otherwise falls through to the Atlantic.
sea('caribbean','Caribbean Sea',['Caribbean Sea','Gulf of Honduras','Golfo de Urabá','Lago de Maracaibo'], {
  // Enclose the whole inlet, including the detailed shoreline outside the
  // coarser marine-label polygon. The extension meets only land/Caribbean water.
  extension: rectangle(-72.3,8.8,-70.8,11.5),
});

// Natural Earth's ocean layer includes the requested Caspian basin and lagoon.
// No additional lake dataset is loaded.
const water = polygons(ocean.features[0].geometry);
const allocated = [];
const entries = [];
for (const spec of specs) {
  const sourceMask = spec.mask ?? named(...spec.names);
  const mask = spec.extension ? clipping.union(sourceMask,spec.extension) : sourceMask;
  const exclusive = allocated.length ? clipping.difference(mask, ...allocated) : mask;
  const geometry = clipping.intersection(water, exclusive);
  assert(geometry.length, `Empty region ${spec.name}`);
  allocated.push(mask);
  entries.push({...spec, geometry});
  console.log(`Allocated ${spec.name}`);
}
let remaining = clipping.difference(water, ...allocated);
// Broad ocean divisions cross land where possible. Only the open-water sections
// matter: 60°S, Cape Agulhas (20°E), Tasmania (146.9°E), Cape Horn (67.3°W).
// The Denmark Strait south-west of the Greenland–Iceland crossing, north of
// the Arctic Circle, remains Atlantic.
const denmarkStrait = shape([[-45,66.562],[-45,69],[-27,69],[-26.417,68.659],[-23.283,66.562]]);
const basins = [
  ['southern','Southern Ocean',rectangle(-180,-90,180,-60)],
  // North of the Bering Strait, the Chukchi Sea reaches south of the Arctic
  // Circle. Between Greenland and Iceland the limit crosses the Denmark Strait
  // at its narrowest, then follows Iceland to the Norwegian Sea's limit, rather
  // than the circle grazing Iceland's north coast.
  ['arctic','Arctic Ocean',clipping.union(clipping.difference(rectangle(-180,66.562,180,90),denmarkStrait),
    rectangle(-178,65.5,-155,66.562),
    shape([[-30,69.5],[-27,69],[-26.417,68.659],[-23.105,66.443],[-22.905,66.37],[-22.625,66.37],
      [-22.305,66.27],[-21.085,65.09],[-13.665,65.53],[-13.67,65.55],[-10,66.3],[-10,69.5]]))],
  // East of Tasmania the limit runs through Tasman Sea water (already
  // allocated) back to the mainland. North of Australia it crosses open water
  // only between Cape Don and Timor, then through each strait of the Lesser
  // Sunda chain at its narrowest point, over land between crossings: Timor,
  // Alor, Pantar, Lembata, Adonara, Flores, Komodo, Sumbawa, Lombok, Bali,
  // Java, then the Sunda Strait to Sumatra.
  ['indian','Indian Ocean',shape([[20,-60],[146.847,-60],[146.847,-43.641],[147.027,-42.881],
    [148.25,-41.1],[149,-40.5],[150.5,-37.6],[149.5,-37.2],[140,-25],[133,-15],[133,-12.5],
    [132.678,-11.59],[132.378,-11.4],[132.108,-11.42],[131.848,-11.27],[131.768,-11.311],
    [127.313,-8.415],[125.164,-8.625],
    [125.1,-8.358],[124.345,-8.396],
    [124.283,-8.339],[124.055,-8.409],[123.985,-8.338],
    [123.932,-8.271],[123.726,-8.294],[123.526,-8.414],[123.476,-8.314],[123.366,-8.304],
    [123.345,-8.288],[123.036,-8.332],
    [123.026,-8.32],[122.814,-8.377],[122.384,-8.657],[119.804,-8.597],
    [119.587,-8.562],[119.451,-8.56],[119.381,-8.6],
    [119.204,-8.611],[118.99,-8.691],[118.36,-8.571],[118.23,-8.691],[117.82,-8.781],[116.79,-8.584],
    [116.681,-8.556],[116.028,-8.445],
    [115.714,-8.375],[114.448,-8.122],
    [114.405,-8.158],[111.412,-7.482],[106.5,-6.6],[105.997,-5.918],
    [105.783,-5.829],[105,-5],[102.812,-2.216],[99,8],[99,30],[45,35],[35,30],[20,30]])],
  // Follow the continental interior through Mexico and the Central American
  // isthmus. A straight shortcut crosses the Pacific off southern Mexico.
  ['atlantic','Atlantic Ocean',clipping.union(denmarkStrait,shape([[-67.27,-60],[20,-60],[20,30],[45,35],[45,66.562],
    [-100,66.562],[-100,25],[-99,20],[-97,18],[-94.5,17.5],[-92,16.5],
    [-90.5,15.2],[-88.8,14.5],[-86.5,13.3],[-85.2,11.8],[-84,10.1],
    [-83,9.2],[-82,8.7],[-81.2,8.5],[-80.6,8.6],[-80,9.05],[-79.5,9.2],
    [-78.5,9.1],[-77.5,8],[-76.5,6],[-75,1],[-70,-20],
    // East of the Andes, across the Strait of Magellan (already allocated)
    // and Tierra del Fuego, then south along Cape Horn's meridian.
    [-70.5,-40],[-71,-45],[-71.5,-50],[-70.6,-52.2],[-69.3,-52.9],[-67.27,-54.8]]))],
  ['pacific','Pacific Ocean',rectangle(-180,-90,180,90)],
];
for (const [code,name,mask,names = []] of basins) {
  const geometry=clipping.intersection(remaining,mask);
  remaining=clipping.difference(remaining,mask);
  entries.push({code,name,geometry,names});
  console.log(`Allocated ${name}`);
}
assert.equal(remaining.length,0,'All marine water must be allocated');
const pocketLimit = 50;
const area = ring => Math.abs(ring.reduce((a,p,i)=>{const q=ring[(i+1)%ring.length];return a+p[0]*q[1]-q[0]*p[1]},0)/2);
// No answer may be split into separate pieces of water. Coarse sea limits
// strand small coastal pockets: bays between a label polygon and the detailed
// shoreline, channels behind island chains, or slivers beside a basin limit.
// Each pocket joins the neighboring region it shares most boundary with.
// Pockets resolve in rounds, so a pocket bordered only by other pockets
// follows them into their final region. Neighbors share boundary vertices,
// because every region is cut from the same geometry.
const pieces = entries.flatMap(entry => {
  const largest = Math.max(...entry.geometry.map(p=>area(p[0])));
  return entry.geometry.map(polygon => {
    const size = area(polygon[0]);
    // Large pieces cut by the cylindrical seam continue across it.
    const seam = size >= 1 && polygon[0].some(p=>Math.abs(p[0])===180);
    return {entry, owner:entry, polygon, size, resolved: size===largest || seam};
  });
});
for (const piece of pieces) if (!piece.resolved && piece.size >= pocketLimit)
  throw new Error(`${piece.entry.name} has a large detached piece at ${piece.polygon[0][0]}`);
const key = p => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
const vertexPieces = new Map();
pieces.forEach((piece,i) => { for (const ring of piece.polygon) for (const p of ring) {
  const k=key(p); if (!vertexPieces.has(k)) vertexPieces.set(k,new Set()); vertexPieces.get(k).add(i);
}});
for (const [i,piece] of pieces.entries()) {
  if (piece.resolved) continue;
  piece.shared = new Map(); piece.touching = new Map();
  for (const ring of piece.polygon) for (const p of ring) for (const j of vertexPieces.get(key(p)))
    if (j!==i) piece.touching.set(j,(piece.touching.get(j)??0)+1);
  for (const ring of piece.polygon) for (let v=1;v<ring.length;v++) {
    const a=vertexPieces.get(key(ring[v-1])), b=vertexPieces.get(key(ring[v]));
    for (const j of a) if (j!==i&&b.has(j))
      piece.shared.set(j,(piece.shared.get(j)??0)+Math.hypot(ring[v][0]-ring[v-1][0],ring[v][1]-ring[v-1][1]));
  }
}
for (let progress=true; progress;) {
  progress=false;
  for (const piece of pieces) {
    if (piece.resolved) continue;
    // Where several limits meet a coast, one side may carry an extra vertex
    // on the shared edge. Without a matched edge, count shared vertices.
    const byOwner = new Map();
    for (const [j,length] of piece.shared) if (pieces[j].resolved)
      byOwner.set(pieces[j].owner,(byOwner.get(pieces[j].owner)??0)+length);
    if (!byOwner.size) for (const [j,count] of piece.touching) if (pieces[j].resolved)
      byOwner.set(pieces[j].owner,(byOwner.get(pieces[j].owner)??0)+count);
    if (!byOwner.size) continue;
    piece.owner = [...byOwner].sort((x,y)=>y[1]-x[1])[0][0];
    piece.resolved = progress = true;
    if (piece.owner!==piece.entry && piece.size>.05)
      console.log(`Moved ${piece.entry.name} pocket (${piece.size.toFixed(3)} sq°) at ${piece.polygon[0][0].map(n=>n.toFixed(2))} to ${piece.owner.name}`);
  }
}
// polygon-clipping occasionally fails on one batch of near-coincident edges.
// Merging the pockets one at a time then succeeds.
function mergePockets(entry, native, incoming) {
  try { return clipping.union(native, ...incoming.map(p=>[p])); } catch {}
  let geometry = native;
  for (const polygon of incoming) {
    const snapped = polygon.map(r=>r.map(p=>p.map(n=>+n.toFixed(9))));
    try { geometry = clipping.union(geometry, [polygon]); continue; } catch {}
    try { geometry = clipping.union(geometry, clipping.union([snapped])); }
    catch (error) { console.log(`FAILED merging pocket at ${polygon[0][0]} into ${entry.name}: ${error.message}`); }
  }
  return geometry;
}
for (const entry of entries) {
  const own = pieces.filter(p=>p.owner===entry);
  const moved = own.some(p=>p.entry!==entry) || own.length!==entry.geometry.length;
  const native = own.filter(p=>p.entry===entry).map(p=>p.polygon), incoming = own.filter(p=>p.entry!==entry);
  entry.geometry = incoming.length ? mergePockets(entry, native, incoming.map(p=>p.polygon)) : native;
  if (moved) console.log(`${entry.name}: ${own.filter(p=>p.entry!==entry).length} pockets in, now ${entry.geometry.length} pieces`);
}
// Enforce contiguity: besides an answer's main body and the far half of a
// seam-crossing body, only isolated lagoons touching no other region remain.
for (const entry of entries) {
  const main = Math.max(...entry.geometry.map(p=>area(p[0])));
  for (const polygon of entry.geometry) {
    if (area(polygon[0])===main || (area(polygon[0])>=1&&polygon[0].some(p=>Math.abs(p[0])===180))) continue;
    const others = new Set(polygon.flatMap(r=>r.flatMap(p=>[...(vertexPieces.get(key(p))??[])].map(j=>pieces[j].owner))));
    others.delete(entry);
    assert.equal(others.size, 0, `${entry.name} has a detached piece at ${polygon[0][0]}`);
  }
}
const path = ps => ps.map(p=>p.map(r=>'M'+r.map(p=>p.join(',')).join('L')+'Z').join('')).join('');
// Project shared vertices identically. Topology makes a single border mesh.
for (const e of entries) {
  e.geometry=e.geometry.map(p=>p.map(r=>r.map(p=>project(p).map(round))));
  const main = [...e.geometry].sort((a,b)=>area(b[0])-area(a[0]))[0];
  e.anchor=polylabel(main,.001).slice(0,2).map(round);
  e.focusBox=bounds(main[0]).map(round);
  if(e.padded) {
    // Explicitly artificial envelopes: enlarged on land too, like small islands.
    const b=e.focusBox, cx=b[0]+b[2]/2,cy=b[1]+b[3]/2;
    const rx=Math.max(6,b[2]/2+3),ry=Math.max(6,b[3]/2+3);
    const ring=Array.from({length:64},(_,i)=>[round(cx+rx*Math.cos(i*Math.PI/32)),round(cy+ry*Math.sin(i*Math.PI/32))]);
    e.hit=shape(ring);e.focusBox=[cx-rx,cy-ry,rx*2,ry*2].map(round);
  }
}
const topo=topology({regions:{type:'GeometryCollection',geometries:entries.map(e=>({type:'MultiPolygon',coordinates:e.geometry}))}});
const borders=mesh(topo).coordinates;
const drawnEdges = new Set();
function outline(points) {
  let s='', drawing=false;
  for(let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], aa=a.join(','), bb=b.join(',');
    const cut=(a[0]===b[0]&&(a[0]===0||a[0]===worldWidth))||(a[1]===b[1]&&(a[1]===0||a[1]===worldHeight));
    const key=aa<bb?`${aa} ${bb}`:`${bb} ${aa}`;
    // Rounding can collapse a microscopic coastal sliver onto its neighbor.
    if(cut||aa===bb||drawnEdges.has(key)){drawing=false;continue;}
    drawnEdges.add(key);
    if(!drawing)s+='M'+aa;
    s+='L'+bb; drawing=true;
  }
  return s;
}
const canals = [
  {code:'suez',name:'Suez Canal',route:[[32.3,31.27],[32.31,30.91],[32.34,30.6],[32.49,30.36],[32.57,30.05],[32.58,29.93]]},
  {code:'panama',name:'Panama Canal',route:[[-79.92,9.38],[-79.92,9.28],[-79.85,9.18],[-79.77,9.12],[-79.69,9.12],[-79.65,9.04],[-79.59,8.99],[-79.55,8.93]]},
];
for(const e of canals){e.route=e.route.map(p=>project(p).map(round));const b=bounds(e.route);const cx=b[0]+b[2]/2,cy=b[1]+b[3]/2;const rx=Math.max(6,b[2]/2+3),ry=Math.max(6,b[3]/2+3);e.hit=shape(Array.from({length:64},(_,i)=>[round(cx+rx*Math.cos(i*Math.PI/32)),round(cy+ry*Math.sin(i*Math.PI/32))]));e.anchor=[round(cx),round(cy)];e.focusBox=[cx-rx,cy-ry,rx*2,ry*2].map(round);entries.push(e);}
const escape=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;');
const parts=[`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${worldWidth} ${worldHeight}" class="geographic-map water-map" data-wrap-width="${worldWidth}" data-projection="Miller cylindrical" aria-label="World Oceans and Seas">`,
'<title>World Oceans &amp; Seas</title><desc>Made with Natural Earth (public domain). Curated educational water regions with approximate sea limits, detailed coastlines, and enlarged dashed targets for narrow straits and canals. Caspian Sea included; no other standalone lake questions. Canal centerlines are schematic, not navigation charts.</desc>',
`<style>.water-map{background:#b5d7e3;--land:#b5d7e3;--solved:#286890}.water-region{fill:#b5d7e3!important;filter:none!important}.water-region.solved,.water-region.revealed{fill:#286890!important}.water-region .region-fill,.water-sky{fill:inherit;stroke:none!important;fill-rule:evenodd}.water-region .hit-area{fill:inherit!important;fill-opacity:.35;stroke:none!important;pointer-events:fill}.water-hit-outline{fill:none;stroke:#172f3c;stroke-width:.85;stroke-dasharray:3 3;vector-effect:non-scaling-stroke;pointer-events:none}.water-borders{fill:none;stroke:#111;stroke-width:.65;vector-effect:non-scaling-stroke;pointer-events:none}.water-canal{fill:none;stroke:#467c99;stroke-width:1.7;vector-effect:non-scaling-stroke;pointer-events:stroke}.water-region.solved .water-canal{stroke:#183e5f}.water-region:focus-visible :is(.region-fill,.water-sky),.water-region:focus-visible .hit-area{filter:brightness(1.2)}@media(hover:hover){.water-region:hover :is(.region-fill,.water-sky),.water-region.wrap-hover :is(.region-fill,.water-sky){filter:brightness(1.14)}}</style>`,
`<rect width="${worldWidth}" height="${worldHeight}" fill="#c8c4b6" pointer-events="none"/>`];
// Entire tile is muted land; the exact ocean polygons cut every coast/island out.
// A wide or tall viewport shows space above 90°N. That space belongs to the
// Arctic Ocean, so it takes the Arctic's color, hover, and clicks. It is a
// separate path: title placement and thumbnails read only .region-fill. It
// overlaps the map by one unit (~0.03°, all Arctic water) to hide the seam.
const sky = worldHeight*4;
const extras = {arctic:`<path class="water-sky" d="M0,${-sky}L${worldWidth},${-sky}L${worldWidth},1L0,1Z"/>`};
for(const e of [...entries].sort((a,b)=>Number(!!a.hit)-Number(!!b.hit))) {
 parts.push(`<g data-country="${e.code}" class="map-region water-region" data-focus-box="${e.focusBox.join(' ')}"><title>${escape(e.name)}</title>${e.hit?`<path class="hit-area" data-min-target-width="12" d="${path(e.hit)}"/><path class="water-hit-outline" d="${path(e.hit)}"/>`:''}${e.geometry?`<path class="region-fill" d="${path(e.geometry)}"/>`:`<path class="water-canal" d="M${e.route.map(p=>p.join(',')).join('L')}"/>`}${extras[e.code]??''}</g>`);
}
parts.push(`<path class="water-borders" d="${borders.map(outline).join('')}"/></svg>\n`);
const svg=parts.join('\n');
const roster=entries.map(({code,name})=>({code,name,microstate:false}));
await writeFile(new URL('assets/maps/world-waters.svg',root),svg);
await writeFile(new URL('assets/maps/world-waters.countries.json',root),JSON.stringify(roster,null,2)+'\n');
await writeFile(new URL('assets/maps/world-waters.manifest.json',root),JSON.stringify({sources,projection:'Miller cylindrical',viewBox:[0,0,worldWidth,worldHeight],wrapWidth:worldWidth,notes:['Caspian Sea included by request; no other standalone lake questions. Connected Maracaibo basin grouped with the Caribbean.','Natural Earth marine label limits are approximate. Detailed ocean geometry supplies coastlines.','Small straits and canals use artificial dashed click envelopes. Canal routes are schematic.','Sub-seas omitted from the roster are grouped with their named sea or parent ocean.'],regions:Object.fromEntries(entries.map(e=>[e.code,{name:e.name,anchor:e.anchor,focusBox:e.focusBox,sourceNames:e.names??[],artificialTarget:!!e.hit,schematic:!!e.route}]))},null,2)+'\n');
await generateWaterThumbnail();
console.log(`Wrote ${roster.length} targets; ${svg.length} SVG bytes.`);
