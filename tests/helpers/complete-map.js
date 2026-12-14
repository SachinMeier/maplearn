// Finish through the game's keyboard interaction without depending on menu actions.
export async function completeMap(page) {
  await page.evaluate(() => {
    const regions = [...document.querySelectorAll('#map-surface [data-country]')];
    for (let i = 0; i < regions.length && !document.querySelector('#complete-dialog').open; i++) {
      const name = document.getElementById('country-name').textContent;
      const target = regions.find(region => region.getAttribute('aria-label') === name);
      if (!target) throw new Error(`Missing target: ${name}`);
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    }
  });
}
