import { baseURL } from './scripts/royal-test-env.mjs';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
const b=await chromium.launch();
try{
 const p=await b.newPage({viewport:{width:1440,height:1000},serviceWorkers:'block'});
 await p.goto(new URL("/#/world-waters",baseURL).href);await p.waitForFunction(()=>!document.querySelector('#country-pill').disabled);await p.evaluate(()=>document.fonts.ready);
 const names=['Chad','Gulf of California','Gulf of St. Lawrence','Saint Vincent and the Grenadines','Democratic Republic of the Congo'];
 const rows=[];
 for(const width of [1440,768,390,320]){
  await p.setViewportSize({width,height:1000});
  for(const name of names){
   await p.evaluate(name=>{document.querySelector('#country-name').textContent=name;document.querySelector('#progress').textContent='20 / 57';},name);
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const result=await p.locator('#country-pill').evaluate(pill=>{
    const label=pill.querySelector('#country-name'),counter=pill.querySelector('.progress');
    const range=document.createRange();range.selectNodeContents(label);
    const text=range.getBoundingClientRect(),n=label.getBoundingClientRect(),c=counter.getBoundingClientRect(),b=pill.getBoundingClientRect();
    const pseudo=getComputedStyle(pill,'::before');
    const edge=b.left+parseFloat(pseudo.left)+(b.width-2*parseFloat(pseudo.left))*92/640;
    return {left:text.left-edge,right:c.left-text.right,titleWidth:label.scrollWidth,fits:label.scrollWidth<=label.clientWidth+.5,counterFits:c.right<=b.right,inside:text.top>=n.top&&text.bottom<=n.bottom};
   });
   assert.ok(Math.abs(result.left-result.right)<2.1,`${width} ${name}: unequal spacing ${JSON.stringify(result)}`);
   assert.ok(result.fits&&result.counterFits&&result.inside,`${width} ${name}: overflow`);rows.push({width,name,left:result.left.toFixed(1),right:result.right.toFixed(1)});
   if(name==='Gulf of California'&&[1440,390].includes(width)){
    const r=await p.locator('#country-pill').boundingBox();const x=Math.max(0,r.x-(width>600?46:28)),y=r.y-(width>600?26:20);
    await p.screenshot({path:`preview-screenshots/pill-spacing-${width}.png`,clip:{x,y,width:Math.min(width-x,r.width+(width>600?92:56)),height:r.height+(width>600?52:40)},scale:'css'});
   }
  }
 }
 console.log(JSON.stringify(rows,null,2));
}finally{await b.close();}
