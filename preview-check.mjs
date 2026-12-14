import { baseURL } from './scripts/royal-test-env.mjs';
import { chromium } from '@playwright/test';
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1,serviceWorkers:'allow'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto(new URL("/",baseURL).href);await page.locator('#world-button').waitFor();await page.evaluate(()=>navigator.serviceWorker.ready);await page.reload();await page.waitForFunction(()=>![...document.querySelectorAll('.download-status')].some(e=>e.textContent.includes('Checking')));await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:'preview-screenshots/home.png',fullPage:true});
for(const [name,route] of [['world','world'],['cities-world','cities?scope=world&time=unlimited'],['cities-us','cities?scope=us&time=unlimited'],['waters','world-waters'],['manhattan','nyc-manhattan']]){await page.goto(new URL("/#/",baseURL).href+route);await page.locator('#map-surface>svg').waitFor({timeout:60000});await page.waitForFunction(()=>document.querySelector('#country-name').textContent!=='Loading…');await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(400);await page.screenshot({path:`preview-screenshots/${name}.png`});console.log(name,await page.locator('#country-name').textContent());}
await page.click('#menu-button');await page.waitForTimeout(250);await page.screenshot({path:'preview-screenshots/menu.png'});
await page.setViewportSize({width:390,height:844});for(const [name,route] of [['world','world'],['cities-us','cities?scope=us&time=2']]){await page.goto(new URL("/#/",baseURL).href+route);await page.locator('#map-surface>svg').waitFor();await page.waitForFunction(()=>document.querySelector('#country-name').textContent!=='Loading…');await page.waitForTimeout(400);await page.screenshot({path:`preview-screenshots/${name}-mobile.png`});}
console.log({errors});await browser.close();
