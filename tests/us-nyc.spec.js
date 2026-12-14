import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { usNycMaps } from '../us-nyc-maps.js';

for (const map of usNycMaps) {
  const manifest = JSON.parse(readFileSync(new URL(`../assets/maps/${map.id}.manifest.json`, import.meta.url)));
  const total = manifest.stats.playable;
  test(`${map.name}: menu, every native target, pointer scoring, reveal, and retry`, async ({ page, isMobile }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.locator(`#${map.id}-button`).click();
    await expect(page.locator('#setup-dialog')).not.toBeVisible();
    await expect(page.locator('#progress')).toHaveText(`0 / ${total}`);
    await expect(page.locator('#menu-title')).toHaveText(map.name);
    await expect(page).toHaveTitle(`${map.name} · Terra Cognita`);
    expect(await page.locator('#map-surface > svg').getAttribute('data-wrap-width')).toBeNull();
    await page.keyboard.press('Tab');
    const failures = await page.evaluate(regions => {
      const bad = [];
      for (const [code, item] of Object.entries(regions)) {
        if (!item.playable) continue;
        const region = document.querySelector(`[data-country="${code}"]`);
        region.focus();
        const point = new DOMPoint(...item.anchor).matrixTransform(region.ownerSVGElement.getScreenCTM());
        const hit = document.elementFromPoint(point.x, point.y)?.closest('[data-country]');
        if (hit?.dataset.country !== code) bad.push({ code, actual: hit?.dataset.country, point: [point.x, point.y] });
        if (!region.querySelector('.region-fill').isPointInFill(new DOMPoint(...item.anchor))) bad.push({ code, outsideFill: true });
        if (getComputedStyle(region.querySelector('.region-fill')).stroke !== 'none') bad.push({ code, strokedFill: true });
      }
      return bad;
    }, manifest.regions);
    expect(failures).toEqual([]);
    const targetName = await page.locator('#country-name').textContent();
    const target = page.locator('#map-surface').getByRole('button', { name: targetName, exact: true });
    const code = await target.getAttribute('data-country');
    const wrong = page.locator(`[data-country]:not([data-country="${code}"])`).first();
    await wrong.press('Enter');
    await expect(page.locator('#menu-incorrect')).toHaveText('1');
    await target.focus();
    const getPoint = () => target.evaluate((region, anchor) => {
      const p = new DOMPoint(...anchor).matrixTransform(region.ownerSVGElement.getScreenCTM());
      return { x: p.x, y: p.y };
    }, manifest.regions[code].anchor);
    // Center-based zoom can move edge neighborhoods outside the finite frame.
    // Zoom at the target so the subsequent native click stays on screen.
    let point = await getPoint();
    const svg = page.locator('#map-surface > svg');
    const beforeZoom = await svg.getAttribute('viewBox');
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel(0, -160);
    await expect(svg).not.toHaveAttribute('viewBox', beforeZoom);
    point = await getPoint();
    if (isMobile) await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y);
    await expect(page.locator('#progress')).toHaveText(`1 / ${total}`);
    await expect(target).toHaveClass(/solved/);
    await page.locator('#country-pill').click();
    await expect(page.locator('#progress')).toHaveText(`2 / ${total}`);
    await expect(page.locator('#country-pill')).toBeEnabled();
    await page.locator('#menu-button').click();
    await expect(page.locator('#map-credit')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#progress')).toHaveText(`2 / ${total}`);
    await expect(page.locator('#menu-incorrect')).toHaveText('1');
    expect(errors).toEqual([]);
  });
}

test('state and neighborhood switches preserve separate rosters and ignore the world microstate preference', async ({ page }) => {
  await page.goto('/#/us-states?microstates=0');
  await expect(page.locator('#progress')).toHaveText('0 / 50');
  await page.locator('#menu-button').click();
  await page.locator('#menu-dialog').getByRole('link', { name: 'Home', exact: true }).click();
  await page.locator('#nyc-manhattan-button').click();
  await expect(page.locator('#progress')).toHaveText('0 / 64');
  await expect(page.locator('[data-country="CA"]')).toHaveCount(0);
  await expect(page.locator('[data-country="noho-manhattan"]')).toHaveCount(1);
});

test('US river overlay stays visible through zoom and passes pointer input to states', async ({ page }) => {
  await page.goto('/#/us-states');
  await expect(page.locator('#progress')).toHaveText('0 / 50');
  const rivers = page.locator('#map-surface [data-river]');
  await expect(rivers).toHaveCount(29);
  const inspect = () => page.evaluate(() => {
    const svg = document.querySelector('#map-surface > svg');
    const path = svg.querySelector('[data-river="Mississippi"]');
    const point = path.getPointAtLength(path.getTotalLength() * .6);
    const screen = point.matrixTransform(svg.getScreenCTM());
    return { stroke: getComputedStyle(path).strokeWidth, events: getComputedStyle(path).pointerEvents,
      hit: document.elementFromPoint(screen.x, screen.y)?.closest('[data-country]')?.dataset.country,
      x: screen.x, y: screen.y };
  });
  const before = await inspect();
  expect(before.events).toBe('none');
  expect(before.hit).toBeTruthy();
  const svg = page.locator('#map-surface > svg');
  const box = await svg.getAttribute('viewBox');
  await page.mouse.move(before.x, before.y);
  await page.mouse.wheel(0, -150);
  await expect(svg).not.toHaveAttribute('viewBox', box);
  const after = await inspect();
  expect(after.stroke).toBe(before.stroke);
  expect(after.hit).toBeTruthy();
  await expect(page.locator('[data-country]')).toHaveCount(50);
});

test('San Francisco Bay stays visibly connected to the Pacific at overview and detail scales', async ({ page, isMobile }) => {
  const water = JSON.parse(readFileSync(new URL('../assets/maps/us-states.manifest.json', import.meta.url))).referenceWater;
  await page.goto('/assets/maps/us-states.svg');
  const result = await page.locator('svg').evaluate(async (svg, { water, width }) => {
    const samples = ['Sacramento', 'San Joaquin'].map(name => ({ name, point: water.rivers.find(r => r.name === name).outletPoint }))
      .concat(water.sanFranciscoBay.passages);
    const results = [];
    for (const viewBox of [[0, 0, 1200, 760], [95, 275, 40, 40]]) {
      const height = Math.round(width * viewBox[3] / viewBox[2]);
      const clone = svg.cloneNode(true);
      clone.setAttribute('viewBox', viewBox.join(' '));
      clone.setAttribute('width', width); clone.setAttribute('height', height);
      // Recolor the real SVG to a water mask while preserving geometry, draw
      // order, borders, and non-scaling stroke widths. This tests visible pixels,
      // not merely whether a water polygon touches an arbitrary shoreline.
      const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      style.textContent = '.geographic-map{background:white!important}.map-region{fill:black!important}.border-mesh{stroke:black!important}.reference-lake{fill:white!important}.reference-river{stroke:white!important}[data-tidal-water="San Francisco Bay system"]{stroke:white!important}';
      clone.append(style);
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
      const image = new Image(); image.src = url; await image.decode();
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d'); context.fillStyle = 'white'; context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height); URL.revokeObjectURL(url);
      const pixels = context.getImageData(0, 0, width, height).data;
      const index = ([x, y]) => Math.floor((y - viewBox[1]) * height / viewBox[3]) * width + Math.floor((x - viewBox[0]) * width / viewBox[2]);
      const ocean = index(samples.find(p => p.name === 'Pacific Ocean').point);
      const visited = new Uint8Array(width * height), queue = [ocean]; visited[ocean] = 1;
      for (let i = 0; i < queue.length; i++) {
        const p = queue[i], x = p % width, y = Math.floor(p / width);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy, next = ny * width + nx;
          if (nx < 0 || nx >= width || ny < 0 || ny >= height || visited[next] || pixels[next * 4] < 128) continue;
          visited[next] = 1; queue.push(next);
        }
      }
      results.push({ viewBox, disconnected: samples.filter(s => !visited[index(s.point)]).map(s => s.name) });
    }
    return results;
  }, { water, width: isMobile ? 390 : 1500 });
  for (const r of result) expect(r.disconnected, `View ${r.viewBox.join(' ')}`).toEqual([]);
});
