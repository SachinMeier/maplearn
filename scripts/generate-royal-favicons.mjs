// Render the header's native SVG compass into every browser/PWA icon size.
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
const root=new URL('../',import.meta.url);
const html=await readFile(new URL('index.html',root),'utf8');
const symbol=html.match(/<symbol id="icon-atlas-compass"[^>]*>([\s\S]*?)<\/symbol>/)[1];
const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" color="#e8ce8a"><rect width="32" height="32" rx="7" fill="#24352a"/>${symbol}</svg>\n`;
await writeFile(new URL('assets/royal/compass.svg',root),svg);
const browser=await chromium.launch();const icons=[];
try{
 const page=await browser.newPage();await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
 for(const size of [16,32,48,180,192,512]){
  await page.setViewportSize({width:size,height:size});const png=await page.screenshot({omitBackground:true});
  await writeFile(new URL(`assets/favicons/icon-${size}.png`,root),png);if(size<=48)icons.push({size,png});
 }
}finally{await browser.close();}
const header=Buffer.alloc(6+16*icons.length);header.writeUInt16LE(1,2);header.writeUInt16LE(icons.length,4);
let offset=header.length;icons.forEach(({size,png},i)=>{const at=6+16*i;header[at]=size;header[at+1]=size;header.writeUInt16LE(1,at+4);header.writeUInt16LE(32,at+6);header.writeUInt32LE(png.length,at+8);header.writeUInt32LE(offset,at+12);offset+=png.length;});
await writeFile(new URL('favicon.ico',root),Buffer.concat([header,...icons.map(x=>x.png)]));
