import { test, expect } from '@playwright/test';

test('search, flip, grade, review, freeze and return to the atlas', async ({ page, isMobile }) => {
  await page.goto('/flashcards/');
  await expect(page.locator('#progress')).toHaveText('1 / 243');
  await page.locator('#modeSelect').selectOption('capitals');
  if (isMobile) await page.locator('#searchToggle').click();
  await page.locator('#countrySearch').fill('Rwanda');
  await page.locator('#countrySearch').press('Enter');
  await expect(page.locator('#front .top')).toHaveText('Rwanda');
  await page.locator('#card').click();
  await expect(page.locator('#card')).toHaveClass(/flipped/);
  await expect(page.locator('#back')).toContainText('Kigali');
  await page.locator('#rightBtn').click();
  await expect(page.locator('#lamp')).toHaveClass('right');
  await expect(page.locator('#front')).not.toContainText('Rwanda');
  await page.locator('#rightScore').click();
  await expect(page.locator('#scoreModalList')).toContainText('Rwanda');
  await page.locator('#scoreModal .icon-btn').click();
  await page.locator('#backBtn').click();
  await expect(page.locator('#front')).toContainText('Rwanda');
  await page.locator('#freezeBtn').click();
  await page.locator('#wrongBtn').click();
  await expect(page.locator('#front')).not.toContainText('Rwanda');
  await expect(page.locator('#wrongScore')).toContainText('0');
  await page.locator('.home').click();
  await expect(page.locator('#home')).toBeVisible();
});

test('touch drag reveals the next front and can be cancelled or committed', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.route('**/data/cards.json', async route => {
    const response = await route.fetch();
    await route.fulfill({ json: (await response.json()).slice(0, 2) });
  });
  await page.goto('/flashcards/');
  await expect(page.locator('#progress')).toHaveText('1 / 2');
  const client = await page.context().newCDPSession(page);
  const touch = (type, x) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: x ? [{ x, y: 405 }] : [],
  });
  for (const dx of [42, -128, 128]) {
    const front = page.locator('#front img');
    const current = await front.getAttribute('src');
    const next = await page.locator('#under img').getAttribute('src');
    await touch('touchStart', 190);
    await touch('touchMove', 190 + dx);
    await expect(page.locator('#lamp')).toHaveClass(dx > 0 ? 'right' : 'wrong');
    await touch('touchEnd');
    await expect(front).toHaveAttribute('src', dx === 42 ? current : next);
    await expect(page.locator('#card')).not.toHaveClass(/flipped/);
  }
  await expect(page.locator('#progress')).toHaveText('1 / 1');
  await expect(page.locator('#rightScore')).toContainText('1');
  await expect(page.locator('#wrongScore')).toContainText('1');
  await touch('touchStart', 190);
  await touch('touchMove', 310);
  await expect(page.locator('#under')).toContainText('Congratulations!');
  await touch('touchEnd');
  await page.locator('#front .complete-reset-btn').click();
  await expect(page.locator('#progress')).toHaveText('1 / 2');
});

test.describe('offline flashcards', () => {
  test.use({ serviceWorkers: 'allow' });
  test('a single download serves all modes offline', async ({ page, context }) => {
    test.setTimeout(60000);
    await page.goto('/');
    await page.locator('[data-download-map="flashcards"]').click();
    await expect(page.locator('#download-status-flashcards')).toHaveText('Saved', { timeout: 30000 });
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Flashcards' }).click();
    await page.reload();
    for (const mode of ['outlines', 'flags', 'capitals']) {
      await page.locator('#modeSelect').selectOption(mode);
      await expect(page.locator('#progress')).toHaveText('1 / 243');
      await page.locator('#front img').evaluate(image => image.decode());
    }
    await page.locator('.home').click();
    await page.locator('#flashcards-card').hover();
    await page.locator('[data-download-map="flashcards"]').click();
    await expect(page.locator('#download-status-flashcards')).toContainText('MB');
  });
});
