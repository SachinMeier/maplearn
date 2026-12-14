import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

for (const id of ['world', 'us-states', 'europe', 'africa', 'oceania', 'north-america', 'french-departments']) {
  test(`${id}: reference rivers stay below borders and do not become quiz targets`, async ({ page }) => {
    await page.goto(`/#/${id}?microstates=0`);
    await expect(page.locator('#country-pill')).toBeEnabled();
    const result = await page.locator('#map-surface > svg').evaluate(svg => {
      const paths = [...svg.querySelectorAll('.atlas-river')];
      const borders = svg.querySelector('.borders, .border-mesh');
      return { count: paths.length, targets: paths.some(p => p.closest('[data-country]')),
        belowBorders: paths.every(p => Boolean(p.compareDocumentPosition(borders) & Node.DOCUMENT_POSITION_FOLLOWING)),
        styles: paths.map(p => { const s = getComputedStyle(p); return [s.pointerEvents, s.stroke, s.strokeWidth, s.vectorEffect]; }),
        wrapped: Boolean(svg.querySelector('[data-wrap-offset] use')) };
    });
    expect(result.count).toBeGreaterThan(0);
    expect(result.targets).toBe(false);
    expect(result.belowBorders).toBe(true);
    expect(result.styles.every(s => s.join('|') === 'none|rgb(76, 142, 168)|1.9px|non-scaling-stroke')).toBe(true);
    if (id === 'world') expect(result.wrapped).toBe(true);
    // A river overlay must not prevent a region from completing normally.
    const name = await page.locator('#country-name').textContent();
    await page.locator('#map-surface').getByRole('button', { name, exact: true }).press('Enter');
    await expect(page.locator('#progress')).toContainText('1 /');
  });
}

test('coincident and crossing rivers preserve blue water and the black border core', async ({ page }) => {
  await page.goto('/');
  const pixels = await page.evaluate(async () => {
    const { styleAtlas } = await import('/atlas-style.js');
    const svg = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240">
      <style>.region-fill{fill:#f6f0db}.border-mesh{fill:none;stroke:#252d29;stroke-width:.7;vector-effect:non-scaling-stroke}</style>
      <g data-country="CA"><path class="region-fill" d="M10,10L60.25,10L60.25,110L10,110Z"/></g>
      <g data-country="RU"><path class="region-fill" d="M60.25,10L110,10L110,110L60.25,110Z"/></g>
      <g class="borders"><path class="border-mesh" d="M60.25,10L60.25,110"/></g>
      <g class="reference-water"><path class="reference-river" d="M60.25,30L60.25,90M10,60.25L110,60.25"/></g>
    </svg>`, 'image/svg+xml').documentElement;
    styleAtlas(svg);
    const image = new Image();
    image.src = 'data:image/svg+xml;base64,' + btoa(new XMLSerializer().serializeToString(svg));
    await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 240;
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    const at = (x, y) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3);
    return { border: at(120, 80), crossing: at(120, 120), river: at(150, 120),
      withRiver: at(121, 80), withoutRiver: at(121, 40) };
  });
  expect(pixels.border.every(value => value < 100)).toBe(true);
  expect(pixels.crossing.every(value => value < 100)).toBe(true);
  expect(pixels.river).toEqual([76, 142, 168]);
  expect(pixels.withRiver[2]).toBeGreaterThan(pixels.withoutRiver[2]);
});

test('new river assets are included in each offline download', async ({ page }) => {
  await page.goto('/offline-catalog.json');
  const catalog = JSON.parse(await page.locator('body').textContent());
  for (const id of ['world', 'us-states', 'europe', 'africa', 'oceania']) {
    const map = catalog.maps.find(map => map.id === id);
    const asset = `assets/maps/${id}.atlas-water.svg`;
    expect(map.files).toContain(asset);
    expect(map.fileHashes[asset]).toBeTruthy();
    const manifest = JSON.parse(readFileSync(new URL(`../assets/maps/${id}.atlas-water.manifest.json`, import.meta.url)));
    expect(manifest.clippedToLand).toBe(true);
    expect(manifest.rivers.length).toBeGreaterThan(0);
  }
});
