import { test, expect } from '@playwright/test';

// Screen position of a geographic point, through the variant's own projection
// (on whichever wrapped world is in view, for the World variant).
async function screen(page, lon, lat) {
  return page.evaluate(async ([lon, lat]) => {
    const { projectionFor } = await import('/cities.js');
    const svg = document.querySelector('#map-surface > svg');
    const id = svg.classList.contains('cities-us-map') ? 'cities-us' : 'cities';
    const projection = projectionFor(await (await fetch(`/assets/maps/${id}.manifest.json`)).json());
    let [x, y] = projection.project(lon, lat);
    const view = svg.viewBox.baseVal;
    if (projection.wrapWidth) x += Math.round((view.x + view.width / 2 - x) / projection.wrapWidth) * projection.wrapWidth;
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
    return { x: p.x, y: p.y };
  }, [lon, lat]);
}
async function pin(page, lon, lat) {
  const point = await screen(page, lon, lat);
  await page.mouse.click(point.x, point.y);
}
async function name(page, text) {
  await expect(page.locator('#city-form')).toBeVisible();
  await page.locator('#city-input').fill(text);
  await page.locator('#city-input').press('Enter');
}

test('World or US and time modes replace the microstate question; a timed round turns red, ends with results and restarts', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Pointer placement is covered on desktop; the phone layout is checked below.');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install();
  await page.goto('/');
  await page.locator('#cities-button').click();
  await expect(page.locator('#time-dialog')).toBeVisible();
  await expect(page.locator('#setup-dialog')).not.toBeVisible();
  await expect(page.getByRole('radio', { name: 'World' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'US' })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: '2 min', exact: true }).click();
  await expect(page).toHaveURL(/#\/cities\?scope=world&time=2$/);
  await expect(page.locator('#menu-title')).toHaveText('Cities: World');
  await expect(page.locator('.city-clock')).not.toHaveClass(/low/);
  // The installed clock still advances in real time, so a slow load may tick once.
  await expect(page.locator('#progress')).toHaveText(/^(2:00|1:5\d) · 0 found$/);
  await expect(page.locator('#country-name')).toHaveText('Tap where a city is');
  await expect(page.locator('#map-note')).toHaveText('City data: GeoNames, CC BY 4.0');

  // Within 100 miles: kept on the map as a red pin, green city and dashed line.
  await pin(page, 2.9, 48.7);
  await expect(page.locator('#country-name')).toHaveText('Name this city');
  await name(page, 'paris');
  await expect(page.locator('#toast')).toHaveText(/^Paris, France · \d+ mi$/);
  await expect(page.locator('#city-form')).toBeHidden();
  const hit = page.locator('[data-world-base] .city-mark.hit');
  await expect(hit).toHaveCount(1);
  await expect(hit.locator('.city-dot.guess')).toHaveCount(1);
  await expect(hit.locator('.city-dot.actual')).toHaveCount(1);
  await expect(hit.locator('.city-line')).toHaveCount(1);
  expect(await hit.locator('.city-dot.actual .core').evaluate(el => getComputedStyle(el).stroke)).toBe('rgb(36, 148, 74)');
  // The neighboring worlds mirror the marks.
  await expect(page.locator('[data-wrap-offset] use')).not.toHaveCount(0);

  // Beyond 100 miles: scored, then removed.
  await pin(page, -3.7, 40.4);
  await name(page, 'Lisbon');
  await expect(page.locator('#toast')).toHaveText(/^Lisbon, Portugal is \d+ mi away$/);
  await expect(page.locator('#menu-incorrect')).toHaveText('1');
  await page.clock.runFor(3000);
  await expect(page.locator('.city-mark.miss')).toHaveCount(0);

  // Unknown names and repeats keep the pin and the text for a quick fix.
  await pin(page, 10, 50);
  await name(page, 'Gotham');
  await expect(page.locator('#city-error')).toHaveText('“Gotham” isn’t one of the 15,000 cities');
  await expect(page.locator('#city-input')).toHaveValue('Gotham');
  await name(page, 'Paris');
  await expect(page.locator('#city-error')).toHaveText('Already found Paris');
  // A city guessed wrong is locked for the rest of the round.
  await name(page, 'Lisbon');
  await expect(page.locator('#city-error')).toHaveText('Already guessed Lisbon this round');
  await page.locator('#city-input').press('Escape');
  await expect(page.locator('#city-form')).toBeHidden();
  await expect(page.locator('.city-dot.pending')).toHaveCount(0);
  await expect(page.locator('#progress')).toHaveText(/^1:\d\d · 1 found$/);

  // The last 30 seconds are shown in red.
  await page.clock.runFor(90000);
  await expect(page.locator('.city-clock')).toHaveText(/^0:(2\d|30)$/);
  await expect(page.locator('.city-clock')).toHaveClass(/low/);
  expect(await page.locator('.city-clock').evaluate(el => getComputedStyle(el).color)).toBe('rgb(157, 47, 33)');
  await page.clock.runFor(31000);
  await expect(page.locator('#complete-dialog')).toBeVisible();
  await expect(page.locator('#complete-title')).toHaveText('Time’s up');
  await expect(page.locator('#final-country-scores')).toBeHidden();
  await expect(page.locator('#final-found')).toHaveText('1');
  await expect(page.locator('#final-guesses')).toHaveText('2');
  await expect(page.locator('#final-average')).toHaveText(/^\d+ mi$/);
  await expect(page.locator('#final-found-distance')).toHaveText(/^[\d.]+ mi$/);
  // One find and one failed guess cancel out.
  await expect(page.locator('#final-score')).toHaveText('0.0');
  await page.getByRole('button', { name: 'Close completion' }).click();
  // The finished round can be explored but takes no new pins.
  await pin(page, 139.7, 35.7);
  await expect(page.locator('#city-form')).toBeHidden();
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  await expect(page.locator('#complete-dialog')).toBeVisible();
  await expect(page.locator('#complete-title')).toHaveText('Time’s up');
  await expect(page.locator('#final-found')).toHaveText('1');
  await expect(page.locator('#final-guesses')).toHaveText('2');
  await expect(page.locator('#final-score')).toHaveText('0.0');
  await expect(page.locator('#complete-dialog').getByRole('link', { name: 'Home', exact: true })).toBeVisible();
  await expect(page.locator('#retry-button')).toBeVisible();
  await page.locator('#complete-close').click();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('button', { name: 'Reveal', exact: true })).toBeHidden();
  // Retry is available both after completion and during the next round.
  await expect(page.getByRole('button', { name: 'End game', exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('#progress')).toHaveText(/^(2:00|1:5\d) · 0 found$/);
  await expect(page.locator('.city-mark')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'End game', exact: true })).toBeVisible();
  await page.clock.runFor(10000);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('#progress')).toHaveText(/^(2:00|1:5\d) · 0 found$/);
  await expect(page.locator('#menu-dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.locator('#home')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the US variant: insets, state names, Washington DC, and no US cities in the World variant', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop pointer flow.');
  await page.goto('/');
  await page.locator('#cities-button').click();
  await page.getByRole('radio', { name: 'US' }).click();
  await expect(page.getByRole('radio', { name: 'US' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Unlimited', exact: true }).click();
  await expect(page).toHaveURL(/#\/cities\?scope=us&time=unlimited$/);
  await expect(page.locator('#menu-title')).toHaveText('Cities: US');
  await expect(page.locator('#map-surface > svg.cities-us-map')).toBeVisible();
  await expect(page.locator('#map-surface > svg')).not.toHaveAttribute('data-wrap-width');
  for (const [lon, lat, text, label] of [[-87.7, 41.9, 'chicago', 'Chicago, Illinois'], [-157.85, 21.3, 'Honolulu', 'Honolulu, Hawaii'],
    [-149.9, 61.2, 'Anchorage', 'Anchorage, Alaska'], [-66.1, 18.45, 'San Juan', 'San Juan, Puerto Rico'],
    [-77.03, 38.9, 'Washington DC', 'Washington, District of Columbia']]) {
    await pin(page, lon, lat);
    await name(page, text);
    await expect(page.locator('#toast')).toHaveText(new RegExp(`^${label} · [\\d.]+ mi$`));
  }
  await expect(page.locator('#progress')).toHaveText('5 found');
  await expect(page.locator('.city-mark.hit')).toHaveCount(5);
  // Open sheet corners between insets are not part of the map.
  const box = await page.locator('#map-surface > svg').boundingBox();
  const corner = await page.evaluate(() => new DOMPoint(1190, 20).matrixTransform(document.querySelector('#map-surface > svg').getScreenCTM()));
  if (corner.x < box.x + box.width && corner.y > box.y) { await page.mouse.click(corner.x, corner.y); await expect(page.locator('#city-form')).toBeHidden(); }
  // The choice is remembered for the next round; the World list has no US cities.
  await page.goto('/');
  await page.locator('#cities-button').click();
  await expect(page.getByRole('radio', { name: 'US' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'World' }).click();
  await page.getByRole('button', { name: 'Unlimited', exact: true }).click();
  await expect(page.locator('#map-surface > svg.cities-map:not(.cities-us-map)')).toBeVisible();
  await expect(page.locator('#load-error')).toBeHidden();
  await pin(page, -87.7, 41.9);
  await name(page, 'Chicago');
  await expect(page.locator('#city-error')).toHaveText('“Chicago” isn’t one of the 15,000 cities');
});

test('the mouse pointer is a native pushpin cursor that straightens as it is pressed into the map', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones have no pointer.');
  await page.goto('/#/cities?scope=world&time=unlimited');
  await expect(page.locator('#progress')).toHaveText('0 found');
  const map = page.locator('#map-surface > svg');
  const cursor = () => map.evaluate(el => getComputedStyle(el).cursor);
  // A real cursor image (drawn by the system: no lag, the user's own pointer
  // speed) whose hotspot is the needle tip; no page element follows the mouse.
  expect(await cursor()).toMatch(/^url\("data:image\/svg\+xml,.*rotate\(32%2014%2044\).*"\) 14 44, crosshair$/);
  await expect(page.locator('.pin-cursor')).toHaveCount(0);
  const at = await screen(page, 10, 50);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await expect.poll(cursor).toContain('rotate(6%2014%2044)');
  await expect(map).toHaveAttribute('data-pin-frame', '3');
  await page.mouse.up();
  await expect.poll(cursor).toContain('rotate(32%2014%2044)');
  await expect(page.locator('.city-dot.pending')).toHaveCount(1);
  // Panning shows the grabbing hand; a finished round restores the normal pointer.
  await page.locator('#city-cancel').click();
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y + 30, { steps: 4 });
  expect(await cursor()).toBe('grabbing');
  await page.mouse.up();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('button', { name: 'End game', exact: true }).click();
  await page.getByRole('button', { name: 'Close completion' }).click();
  expect(await cursor()).not.toContain('data:image');
});

test('unlimited rounds end from the menu; links without a time ask for one', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop pointer flow.');
  await page.goto('/#/cities');
  await expect(page.locator('#time-dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Unlimited', exact: true }).click();
  await expect(page.locator('#progress')).toHaveText('0 found');
  await pin(page, 139.8, 35.7);
  await name(page, 'TOKYO');
  await expect(page.locator('#progress')).toHaveText('1 found');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('button', { name: 'End game', exact: true }).click();
  await expect(page.locator('#complete-title')).toHaveText('Finished');
  await expect(page.locator('#final-found')).toHaveText('1');
  // Retry starts a fresh round in the same mode; other maps restore their own scores.
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('#progress')).toHaveText('0 found');
  await expect(page.locator('.city-mark')).toHaveCount(0);
  await page.goto('/#/world?microstates=1');
  await expect(page.locator('#final-country-scores')).toBeAttached();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('button', { name: 'Reveal', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'End game', exact: true })).toBeHidden();
});

test('phones pin with a tap and type above the keyboard', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Phone layout.');
  await page.goto('/#/cities?scope=world&time=5');
  await expect(page.locator('#progress')).toHaveText('5:00 · 0 found');
  const box = await page.locator('#map-surface').boundingBox();
  // The open space above the map is not on the globe.
  await page.touchscreen.tap(box.x + box.width / 2, box.y + 40);
  await expect(page.locator('#city-form')).toBeHidden();
  await pin(page, 2.35, 48.85);
  await expect(page.locator('#city-form')).toBeVisible();
  const form = await page.locator('#city-form').boundingBox();
  expect(form.y).toBeLessThan(box.height / 3);
  await name(page, 'Paris');
  await expect(page.locator('#progress')).toHaveText(/· 1 found$/);
});
