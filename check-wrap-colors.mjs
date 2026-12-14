import { baseURL } from './scripts/royal-test-env.mjs';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
  await page.goto(new URL("/",baseURL).href);
  await page.locator('#world-button').click();
  await page.locator('#without-microstates').click();
  await page.waitForFunction(() => !document.querySelector('#country-pill').disabled);
  // Compare rendered pixels: computed styles cannot inspect SVG use shadow trees.
  await page.addStyleTag({ content: '.map-surface:after,.hover-highlight{display:none!important}' });
  const colors = [];
  for (const offset of [-1, 0, 1]) {
    const point = await page.locator('#map-surface > svg').evaluate((svg, offset) => {
      svg.setAttribute('viewBox', `${offset * 3600} 2000 1800 640`);
      svg.querySelectorAll('[data-wrap-offset]').forEach(g => g.style.display = '');
      const p = new DOMPoint(900 + offset * 3600, 2500).matrixTransform(svg.getScreenCTM());
      return [Math.round(p.x), Math.round(p.y)];
    }, offset);
    const png = await page.screenshot();
    colors.push(await page.evaluate(async ({png, point}) => {
      const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
      const canvas = document.createElement('canvas'); canvas.width=img.width; canvas.height=img.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      return [...ctx.getImageData(...point,1,1).data];
    }, {png:png.toString('base64'),point}));
  }
  console.log('Antarctica west, original, east:', colors);
  assert.deepEqual(colors[0], colors[1]);
  assert.deepEqual(colors[2], colors[1]);
} finally { await browser.close(); }
