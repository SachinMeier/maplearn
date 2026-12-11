import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const countries = JSON.parse(readFileSync(new URL('../data/countries.json', import.meta.url)))
  .filter(country => ['AD', 'AE', 'AF', 'AI'].includes(country.code));
const key = 'maplearn.progress.world.microstates-1';

test.beforeEach(async ({ page }) => {
  await page.route('**/data/countries.json', route => route.fulfill({ json: countries }));
});

async function target(page) {
  const name = await page.locator('#country-name').textContent();
  return page.locator('#map-surface').getByRole('button', { name, exact: true });
}

test('even an untouched queue and wrong guesses survive reload', async ({ page }) => {
  await page.goto('/#/world?microstates=1');
  await expect(page.locator('#progress')).toHaveText('0 / 4');
  const first = await page.locator('#country-name').textContent();
  const queue = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).queue, key);
  await page.reload();
  await expect(page.locator('#country-name')).toHaveText(first);
  const code = await (await target(page)).getAttribute('data-country');
  await page.locator(`[data-country]:not([data-country="${code}"])`).first().press('Enter');
  await page.reload();
  await expect(page.locator('#country-name')).toHaveText(first);
  await expect(page.locator('#menu-incorrect')).toHaveText('1');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).queue, key)).toEqual(queue);
});

test('reloading during a reveal preserves the result and advances to the saved target', async ({ page }) => {
  await page.goto('/#/world?microstates=1');
  await expect(page.locator('#progress')).toHaveText('0 / 4');
  const code = await (await target(page)).getAttribute('data-country');
  // Click and reload in the same task, before the reveal's delayed prompt update.
  await page.evaluate(() => {
    document.getElementById('country-pill').click();
    location.reload();
  });
  await expect(page.locator('#progress')).toHaveText('1 / 4');
  await expect(page.locator('#country-pill')).toBeEnabled();
  await expect(page.locator('#menu-reveals')).toHaveText('1');
  await expect(page.locator(`[data-country="${code}"]`)).toHaveClass(/revealed/);
  await expect(page.locator(`[data-title-for="${code}"]`)).toHaveCount(1);
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  await expect(page.locator('#country-name')).toHaveText(countries.find(country => country.code === saved.queue[1]).name);
});

test('maps and microstate options retain separate rounds when revisited', async ({ page }) => {
  await page.goto('/#/world?microstates=1');
  await expect(page.locator('#progress')).toHaveText('0 / 4');
  await (await target(page)).press('Enter');
  const next = await page.locator('#country-name').textContent();
  await page.goto('/#/world?microstates=0');
  await expect(page.locator('#progress')).toHaveText('0 / 3');
  await page.locator('#country-pill').click();
  await expect(page.locator('#country-pill')).toBeEnabled();
  const filteredNext = await page.locator('#country-name').textContent();
  await page.goto('/#/us-states?microstates=0');
  await expect(page.locator('#progress')).toHaveText('0 / 50');
  await (await target(page)).press('Enter');
  const stateNext = await page.locator('#country-name').textContent();
  await page.goto('/#/');
  await expect(page.locator('#home')).toBeVisible();
  await page.goto('/#/world?microstates=1');
  await expect(page.locator('#progress')).toHaveText('1 / 4');
  await expect(page.locator('#country-name')).toHaveText(next);
  await expect(page.locator('#menu-correct')).toHaveText('1');
  await expect(page.locator('#menu-reveals')).toHaveText('0');
  await page.goto('/#/world?microstates=0');
  await expect(page.locator('#progress')).toHaveText('1 / 3');
  await expect(page.locator('#country-name')).toHaveText(filteredNext);
  await expect(page.locator('#menu-reveals')).toHaveText('1');
  // Maps without microstates share their round regardless of that preference.
  await page.goto('/#/us-states?microstates=1');
  await expect(page.locator('#progress')).toHaveText('1 / 50');
  await expect(page.locator('#country-name')).toHaveText(stateNext);
});

test('damaged saves start fresh and unavailable storage does not prevent play', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.evaluate(key => localStorage.setItem(key, '{broken'), key);
  await page.goto('/#/world?microstates=1');
  await expect(page.locator('#progress')).toHaveText('0 / 4');
  await (await target(page)).press('Enter');
  await expect(page.locator('#progress')).toHaveText('1 / 4');
  await page.addInitScript(() => {
    Storage.prototype.getItem = Storage.prototype.setItem = () => { throw new Error('Storage unavailable'); };
  });
  await page.reload();
  await expect(page.locator('#progress')).toHaveText('0 / 4');
  await (await target(page)).press('Enter');
  await expect(page.locator('#progress')).toHaveText('1 / 4');
  expect(errors).toEqual([]);
});
