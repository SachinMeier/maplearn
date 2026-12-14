import { baseURL } from './scripts/royal-test-env.mjs';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
const browser=await chromium.launch();
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000},serviceWorkers:'block'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(new URL("/",baseURL).href);
 await page.locator('[data-renderer="three"]').waitFor();await page.locator('.fresco-muses>img').evaluate(i=>i.decode());
 const r=await page.locator('.fresco-muses').boundingBox();
 const handClip={x:r.x+r.width*1142/1754,y:r.y+r.height*192/897,width:r.width*24/1754,height:r.height*44/897};
 const hand=await page.screenshot({clip:handClip});const before=await page.locator('.fresco-ship').getAttribute('data-distant-ship-x');
 await page.waitForTimeout(2200);
 assert.ok(hand.equals(await page.screenshot({clip:handClip})),'Hand stays pixel-identical while rings move');
 assert.ok(Number(await page.locator('.fresco-ship').getAttribute('data-distant-ship-x'))<Number(before),'Distant ship moves left');
 await page.emulateMedia({reducedMotion:'reduce'});await page.waitForTimeout(100);
 const still=await page.locator('.ship-motion').screenshot();await page.waitForTimeout(300);assert.ok(still.equals(await page.locator('.ship-motion').screenshot()));
 // Drive a separate instance through the complete pass without waiting 80 seconds.
 await page.evaluate(async()=>{
  const {createShipMotion,distantShipOffset}=await import('/ship-motion.js');
  const host=document.createElement('div');host.id='motion-test';host.className='fresco-ship';
  host.style.cssText='position:fixed;left:20px;top:20px;right:auto;bottom:auto;width:900px;height:600px;z-index:1000;display:block;background-color:#202d24';document.body.append(host);
  window.motionTest=createShipMotion(host);if(!await motionTest.ready)throw Error('Three.js scene failed');
  if(!(distantShipOffset(63.3)<-1390&&distantShipOffset(63.4)>280))throw Error('Incorrect offscreen wrap');
 });
 for(const [name,time]of[['start',0],['sailing',16000],['returning',69000],['loop',76363.63636]]){
  await page.evaluate(t=>motionTest.paint(t),time);await page.locator('#motion-test').screenshot({path:`preview-screenshots/ship-${name}.png`});
 }
 assert.deepEqual(errors,[]);console.log('Three.js layers render; distant ship moves left and wraps offscreen; hand pixels stay fixed; reduced motion pauses.');
}finally{await browser.close();}
