// Engraved atlas plates from the existing simplified map geometry.
// The playable assets and each map's original projection are left intact.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { maps } from '../maps.js';
const root = new URL('../', import.meta.url);
const out = new URL('assets/royal/thumbnails/', root);
await mkdir(out, { recursive: true });
const read = path => readFile(new URL(path, root), 'utf8');
const esc = s => s.replaceAll('&', '&amp;').replaceAll('<','&lt;');
const replaceColors = source => {
 const colors = {'#e1d2b1':'#d7c189','#c8c4b6':'#bbbba0','#b5d7e3':'#c1c9ae','#70afca':'#829983','#172126':'#6b7052','#151a1b':'#6b7052','#536559':'#6b7052','#172f3c':'#667359','#286890':'#8bada4','#147bb6':'#5d8375','#dfd7c3':'#d7c189','#444b48':'#6b7052','#39733a':'#897746','#a7cba0':'#a4b493','#c43d3d':'#8e6539','#d23f3f':'#8e6539','#000':'#6d7052','#fff':'#f2e5be'};
 return source.replace(/#[0-9a-fA-F]{3,8}\b/g, c=>colors[c.toLowerCase()]||c)
   .replace(/<style>[\s\S]*?<\/style>/g,'').replace(/<title>[\s\S]*?<\/title>/g,'').replace(/<desc>[\s\S]*?<\/desc>/g,'');
};
for (const map of [...maps, {id:'geolearn',name:'Flashcards'}]) {
 const id=map.id;
 let viewBox,body;
 if (id==='geolearn') {
  viewBox='0 0 600 350';
  body=`<g transform="translate(300 166)" fill="none" stroke="#756d45" stroke-width="1.3"><circle r="126"/><circle r="120"/><ellipse rx="49" ry="120" transform="rotate(22)"/><ellipse rx="120" ry="41" transform="rotate(-25)"/><ellipse rx="92" ry="91"/><path d="M-120 0H120M0 -120V120M-102 -58L105 58M-100 61L102 -61" opacity=".6"/>${Array.from({length:48},(_,i)=>`<path transform="rotate(${i*7.5})" d="M0 -${i%4===0?109:115}V-121"/>`).join('')}<circle r="6" fill="#97834e"/><path d="M-49 120L-66 146H66L49 120M-80 153H80M-87 159H87"/></g>`;
 } else {
  // Cities uses a clean world plate with a few engraved city symbols, instead of a dense field of old red pins.
  const source=await read(`assets/maps/${id==='cities'?'world':id}.thumbnail.svg`);
  viewBox=source.match(/viewBox="([^"]+)"/)[1];
  body=replaceColors(source.replace(/^<svg[^>]*>/,'').replace(/<\/svg>\s*$/,''));
  // The plate already supplies the ocean background. Let its grid continue
  // behind the land instead of covering it with a rectangular inset.
  if (id==='world-waters') body=body.replace(/<rect[^>]*\/>/,'');
  if (id==='europe-rivers') {
   // The source uses stylesheet-driven land and rivers. Restore these after
   // stripping gameplay styles, without carrying invisible hit paths into the plate.
   body=body.replace(/<path class="river-hit"[^>]*\/>/g,'');
   body+=`<style>.context-land{fill:#d9c58f;fill-rule:evenodd}.river-region{fill:none;stroke:#42685b}.river-region .river-line{stroke:inherit;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}</style>`;
  }
  if (id==='cities') body+=`<g fill="#8f6939" stroke="#f5e7bd" stroke-width="7">${[[1800,777],[2110,980],[3197,931],[1334,1584],[2572,1072]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="21"/>`).join('')}</g>`;
 }
 const longitude=Array.from({length:9},(_,i)=>`<path d="M${36+i*81} 0V560"/>`).join('');
 const latitude=Array.from({length:7},(_,i)=>`<path d="M0 ${35+i*78}H720"/>`).join('');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 560" role="img"><title>${esc(map.name)}</title><desc>Unframed engraved map thumbnail; original projection preserved.</desc><defs><radialGradient id="sea"><stop stop-color="#d3d7ba"/><stop offset="1" stop-color="#bbc6aa"/></radialGradient><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M-1 1L1 -1M0 7L7 0M6 8L8 6" stroke="#6b653f" stroke-width=".35" opacity=".12"/></pattern></defs><rect width="720" height="560" fill="${id==='world-waters'?'#8bada4':'url(#sea)'}"/><g stroke="#717a58" stroke-width=".65" opacity=".2">${longitude}${latitude}</g><svg class="chart" x="0" y="125" width="720" height="435" viewBox="${viewBox}" preserveAspectRatio="xMidYMax meet" fill="none" stroke="none" style="--land:#d7c189;--solved:#b29055"><style>.reference-river,.river-line{fill:none;stroke:#718e79;stroke-width:.7;vector-effect:non-scaling-stroke}.reference-lake{fill:#c1c9ae;stroke:#829983;stroke-width:.5;vector-effect:non-scaling-stroke}.border-mesh,.borders{fill:none;stroke:#737454;stroke-width:.65;vector-effect:non-scaling-stroke}.context-land{fill:#c7c6a6;stroke:none}.rivers{fill:none;stroke:#829983;stroke-width:.6;vector-effect:non-scaling-stroke}</style>${body}</svg><rect width="720" height="560" fill="url(#hatch)"/></svg>\n`;
 await writeFile(new URL(`${id}.svg`,out),svg);
 console.log(`${id}: ${Math.round(Buffer.byteLength(svg)/1024)} KB`);
}
