import { baseURL } from './scripts/royal-test-env.mjs';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
const b=await chromium.launch();
try {
 const context=await b.newContext({viewport:{width:1440,height:1000}});const p=await context.newPage();
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(new URL("/",baseURL).href);await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller && ![...document.querySelectorAll('.download-status')].some(e=>e.textContent.includes('Checking')));
 await p.locator('.fresco-ship.has-motion').waitFor();await p.evaluate(()=>document.fonts.ready);
 const canvas=p.locator('.ship-motion');const r=await canvas.boundingBox();
 const crop=(x,y,w,h)=>p.screenshot({clip:{x:r.x+r.width*x,y:r.y+r.height*y,width:r.width*w,height:r.height*h}});
 const before=[await crop(.38,.36,.08,.12),await crop(.4,.82,.12,.05),await crop(.4,.65,.12,.06)];
 await p.waitForTimeout(1600);
 const after=[await crop(.38,.36,.08,.12),await crop(.4,.82,.12,.05),await crop(.4,.65,.12,.06)];
 assert.ok(!before[0].equals(after[0]),'Sail pixels should move');assert.ok(!before[1].equals(after[1]),'Water pixels should move');assert.ok(before[2].equals(after[2]),'Main hull stays still');
 await p.emulateMedia({reducedMotion:'reduce'});await p.waitForTimeout(150);const still=await canvas.screenshot();await p.waitForTimeout(250);assert.ok(still.equals(await canvas.screenshot()),'Reduced-motion painting remains static');
 await p.locator('[data-download-map="world"]').click();
 await p.waitForFunction(()=>document.querySelector('#download-status-world').textContent==='Saved');
 assert.equal(await p.locator('#download-status-world .wax-edge').evaluate(e=>getComputedStyle(e).fill),'rgb(185, 154, 87)');
 await p.locator('h1').click();
 const card=p.locator('#world-options>.map-download-card');
 for(const target of [card.locator('.map-card'),card.locator('[data-download-map]')]) {
  await target.hover();const fills=await card.evaluate(e=>[e.querySelector('.map-card'),e.querySelector('.map-download')].map(n=>getComputedStyle(n).backgroundColor));
  assert.deepEqual(fills,['rgb(53, 70, 48)','rgba(0, 0, 0, 0)']);
 }
 await p.mouse.move(5,5);await p.screenshot({path:'preview-screenshots/cards-gold-saved.png',fullPage:true});
 const thumbnails=await p.locator('img.thumbnail').evaluateAll(nodes=>nodes.map(n=>n.src));assert.equal(thumbnails.length,19);
 for(const src of thumbnails){const text=await (await p.request.get(src)).text();assert.ok(!text.includes('ATLAS TERRARUM'));assert.ok(!text.includes('id="corner"'));}
 await p.setViewportSize({width:390,height:844});await p.screenshot({path:'preview-screenshots/cards-gold-mobile.png',fullPage:true});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await context.setOffline(true);await p.reload();await p.locator('#world-button').waitFor();
 assert.equal(await p.locator('#download-status-world').innerText(),'Saved');
 assert.deepEqual(errors,[]);
 console.log('Sails and waves move; main hull stays still; reduced motion is static.');
 console.log('Saved seal, full-card hover, all 19 unframed thumbnails, mobile fit and offline saved state pass.');
} finally {await b.close();}
