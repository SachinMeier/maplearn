// Render the same geographic extent at both revisions, without running the
// site's scripts or loading remote resources from a pull request.
import { chromium } from '@playwright/test';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const [before, after, output] = process.argv.slice(2);
if (!output) throw new Error('Usage: node scripts/map-screenshots.mjs BEFORE AFTER OUTPUT');
const maps = root => join(root, 'assets/maps');
const files = async root => (await readdir(maps(root), { withFileTypes: true }))
  .filter(entry => entry.isFile() && /^[a-z0-9-]+\.svg$/.test(entry.name))
  .map(entry => entry.name);
const [baseFiles, headFiles] = await Promise.all([files(before), files(after)]);
const names = new Set([...baseFiles, ...headFiles]);
const details = {
  'us-states.svg': [
    ['mississippi', '706 423 40 25'],
    ['old-river', '697 525 12.8 8'],
    ['chattahoochee', '828 460 32 20'],
  ],
};
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, javaScriptEnabled: false });
  await page.route('**/*', route => route.abort());
  await page.mouse.move(0, 0);
  for (const name of [...names].sort()) {
    const [a, b] = await Promise.all([
      baseFiles.includes(name) && readFile(join(maps(before), name)),
      headFiles.includes(name) && readFile(join(maps(after), name)),
    ]);
    if (a && b && a.equals(b)) continue;
    for (const [side, svg] of [['before', a], ['after', b]]) {
      if (!svg) continue; // New or deleted map
      await mkdir(join(output, side), { recursive: true });
      const id = name.slice(0, -4);
      for (const [label, box] of [['overview'], ...(details[name] ?? [])]) {
        const data = box ? svg.toString().replace(/viewBox="[^"]+"/, `viewBox="${box}"`) : svg;
        const src = Buffer.from(data).toString('base64');
        await page.setContent(`<body style="margin:0"><img width="1280" height="800" style="object-fit:contain" src="data:image/svg+xml;base64,${src}">`);
        await page.locator('img').evaluate(img => img.decode());
        await page.screenshot({ path: join(output, side, `${id}-${label}.png`) });
      }
    }
  }
} finally {
  await browser.close();
}
