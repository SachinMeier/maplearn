import { baseURL } from './scripts/royal-test-env.mjs';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
const b=await chromium.launch();
try{
 const p=await b.newPage({viewport:{width:1440,height:1000},serviceWorkers:'block'});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(new URL("/",baseURL).href);await p.locator('#world-button').click();
 assert.equal(await p.locator('#setup-dialog button[autofocus]').evaluate(e=>getComputedStyle(e).outlineStyle),'none');
 await p.locator('#without-microstates').click();await p.waitForFunction(()=>!document.querySelector('#country-pill').disabled);
 assert.equal(await p.locator('#country-pill').evaluate(e=>getComputedStyle(e).outlineStyle),'none');
 await p.locator('#menu-button').click();assert.equal(await p.locator('#menu-button').evaluate(e=>getComputedStyle(e).outlineStyle),'none');
 await p.locator('[data-close="menu-dialog"]').click();await p.goto(new URL("/",baseURL).href);await p.locator('#world-button').waitFor();await p.keyboard.press('Tab');
 assert.equal(await p.evaluate(()=>getComputedStyle(document.activeElement).outlineColor),'rgb(200, 203, 187)');
 await p.goto(new URL("/",baseURL).href);
 for(const s of ['#world-button','[data-download-map="world"]'])assert.equal(await p.locator(s).evaluate(e=>getComputedStyle(e).userSelect),'none');
 await p.locator('#cities-button').click();await p.getByRole('radio',{name:'US',exact:true}).click();
 assert.equal(await p.getByRole('radio',{name:'US',exact:true}).evaluate(e=>getComputedStyle(e).outlineStyle),'none');
 assert.deepEqual(errors,[]);console.log('Mouse/touch controls have no extra outline; labels are not selectable; keyboard focus remains visible.');
}finally{await b.close();}
