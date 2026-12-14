import { baseURL } from './scripts/royal-test-env.mjs';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { maps } from './maps.js';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:1440,height:1000}});
const page=await context.newPage();
const errors=[],badResponses=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)badResponses.push(`${r.status()} ${r.url()}`);});
const base=new URL("/",baseURL).href;
await page.goto(base);await page.evaluate(()=>navigator.serviceWorker.ready);await page.reload();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);checks.push('Service worker installs and controls the full preview');
await page.waitForFunction(()=>![...document.querySelectorAll('.download-status')].some(e=>e.textContent.includes('Checking')));await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:'preview-screenshots/home.png',fullPage:true});
for(const map of maps){
 const route=map.id==='cities'?'cities?scope=world&time=unlimited':map.id;
 await page.goto(base+'#/'+route);await page.locator('#map-surface>svg').waitFor({timeout:60000});await page.waitForFunction(()=>document.querySelector('#country-name').textContent!=='Loading…');
 assert.equal(await page.locator('.atlas-frame').count(),1);
 assert.equal(await page.locator('#game button:visible').count(),2,`${map.id}: only existing pill and menu should be visible`);
 assert.equal(await page.locator('.atlas-frame').getAttribute('aria-hidden'),'true');
 assert.equal(await page.locator('.atlas-frame').evaluate(e=>getComputedStyle(e).pointerEvents),'none');
 checks.push(`${map.id}: loads; only pill and hamburger buttons; decorative frame ignores pointer events`);
}
for(const scope of ['world','us']){
 await page.goto(base+`#/cities?scope=${scope}&time=unlimited`);await page.locator('#map-surface>svg').waitFor();await page.waitForFunction(()=>document.querySelector('#country-name').textContent==='Tap where a city is');
 const point=await page.evaluate(async scope=>{const{projectionFor}=await import('./cities.js');const manifest=await(await fetch(`assets/maps/${scope==='world'?'cities':'cities-us'}.manifest.json`)).json();const [lon,lat]=scope==='world'?[2.35,48.86]:[-87.63,41.88];const [x,y]=projectionFor(manifest).project(lon,lat);const p=new DOMPoint(x,y).matrixTransform(document.querySelector('#map-surface>svg').getScreenCTM());return{x:p.x,y:p.y};},scope);
 await page.mouse.click(point.x,point.y);await page.locator('#city-input').fill(scope==='world'?'Paris':'Chicago');await page.locator('#city-input').press('Enter');await page.waitForFunction(()=>document.querySelector('#progress').textContent==='1 found');checks.push(`${scope}: real city placement and scoring through original game logic`);
 await page.click('#menu-button');await page.click('#menu-finish');await page.locator('#complete-dialog').waitFor();assert.equal(await page.textContent('#final-found'),'1');await page.click('#complete-close');checks.push(`${scope}: existing menu and completion flow`);
}
await page.setViewportSize({width:390,height:844});
for(const route of ['world','cities?scope=us&time=2']){
 await page.goto(base+'#/'+route);await page.locator('#map-surface>svg').waitFor();await page.waitForFunction(()=>document.querySelector('#country-name').textContent!=='Loading…');
 const layout=await page.evaluate(()=>{const p=document.querySelector('#country-pill').getBoundingClientRect(),m=document.querySelector('#menu-button').getBoundingClientRect();return{overflow:document.documentElement.scrollWidth>innerWidth,overlap:p.right>m.left,pillFits:p.left>=0&&p.right<=innerWidth,menuFits:m.right<=innerWidth&&m.bottom<=innerHeight};});assert.deepEqual(layout,{overflow:false,overlap:false,pillFits:true,menuFits:true});
 checks.push(`${route}: mobile controls fit without overlap or horizontal overflow`);await page.click('#menu-button');await page.locator('#menu-dialog').waitFor();await page.getByRole('button',{name:'Close menu'}).click();
}
// Long prompt still fits the placard on a narrow screen.
await page.evaluate(()=>document.querySelector('#country-name').textContent='Saint Vincent and the Grenadines');const long=await page.locator('#country-name').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth,right:e.getBoundingClientRect().right,pillRight:e.parentElement.getBoundingClientRect().right}));assert.ok(long.scroll<=long.width+1 && long.right<=long.pillRight);checks.push('Long mobile place names wrap inside the placard');
// Existing offline map downloads must carry the new theme, fonts and artwork.
await page.setViewportSize({width:1440,height:1000});await page.goto(base);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await page.locator('[data-map-download="world"]').count().then(n=>console.log('download selector',n));
const buttons=await page.locator('#world-button').evaluate(el=>{const card=el.closest('.map-download-card');return [...card.querySelectorAll('button')].map(b=>({text:b.textContent.trim(),class:b.className}));});console.log('World download buttons',buttons);
const download=page.locator('#world-button').locator('..').getByRole('button',{name:/Download/,exact:false});await download.click();await page.locator('#world-button').locator('..').locator('.offline-saved').waitFor({timeout:60000});
await context.setOffline(true);await page.goto(base+'#/world');await page.locator('#map-surface>svg').waitFor({timeout:30000});await page.waitForFunction(()=>document.querySelector('#country-name').textContent!=='Loading…');
const offline=await page.evaluate(async()=>({theme:getComputedStyle(document.querySelector('#country-pill'),'::before').backgroundImage,assets:await Promise.all(['royal-atlas.css','assets/royal/placard.svg','assets/royal/corner.svg','assets/royal/carrack.png','assets/royal/fonts/fonts.css'].map(async x=>(await fetch(x)).ok))}));assert.ok(offline.theme.includes('placard.svg'));assert.ok(offline.assets.every(Boolean));checks.push('Downloaded world loads offline with Royal Atlas CSS, gold placard, frame, painting and fonts');await context.setOffline(false);
assert.deepEqual(errors,[]);assert.deepEqual(badResponses,[]);checks.push('No browser exceptions or HTTP failures');
await writeFile('preview-verification.json',JSON.stringify({passed:checks.length,checks,errors,badResponses},null,2)+'\n');console.log(JSON.stringify({passed:checks.length,checks,errors,badResponses},null,2));await browser.close();
