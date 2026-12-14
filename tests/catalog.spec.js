import { test, expect } from '@playwright/test';

test('section headings collapse cards, show counts, and restore working map choices', async ({ page }) => {
  await page.goto('/');
  for (const [id, name, count] of [['continents', 'Continents', 6], ['us', 'US', 5], ['other', 'Other', 7]]) {
    const toggle = page.locator(`#${id}-title button`);
    const cards = page.locator(`#${id}-options`);
    await expect(toggle).toHaveAccessibleName(name);
    await expect(cards.locator('.map-download-card')).toHaveCount(count);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAccessibleName(`${name} (${count})`);
    await expect(toggle).toBeVisible();
    await expect(cards).toBeHidden();
    await expect(page.locator('#world-button')).toBeVisible();
    await toggle.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveAccessibleName(name);
    await expect(cards).toBeVisible();
    await toggle.press('Space');
    await expect(cards).toBeHidden();
    await toggle.click();
    await expect(cards).toBeVisible();
  }
  await expect(page.locator('#world-waters-button')).toHaveText('Oceans and Seas');
  await page.locator('#europe-rivers-button').click();
  await expect(page.locator('.river-map')).toBeVisible();
  await expect(page.locator('#country-pill')).toBeEnabled();
  await expect(page.locator('.river-map .royal-map-art')).toHaveCount(0);
});
