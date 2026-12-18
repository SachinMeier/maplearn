// Screenshot the site's screens at two built revisions and keep the ones that
// differ. Each revision is served from its own dist/ directory. The clock is
// frozen, motion is reduced and Math.random is seeded, so equal code gives
// equal pixels.
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const [before, after, output] = process.argv.slice(2);
if (!output) throw new Error('Usage: node scripts/ui-screenshots.mjs BEFORE AFTER OUTPUT');

// Both revisions use the same origin, one after the other.
const PORT = Number(process.env.SCREENSHOT_PORT || 41731);
const ORIGIN = 'http://127.0.0.1:' + PORT;
const DESKTOP = { viewport: { width: 1280, height: 800 } };
const MOBILE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const TIME = new Date('2026-01-01T12:00:00Z');
const ATTEMPTS = 2;

// The order of the rows in the pull request comment. Each flow below starts
// from a new browser profile and captures one or more of these states. The
// states of changed maps follow these; see mapFlows().
const STATES = [
  'home',
  'home-mobile',
  'microstates-dialog',
  'cities-dialog',
  'game',
  'game-mobile',
  'game-incorrect',
  'game-correct',
  'game-reveal',
  'game-menu',
  'game-menu-mobile',
  'game-complete',
  'game-complete-menu',
  'game-load-error',
  'cities-game',
  'cities-timed',
  'cities-pin',
  'cities-unknown-name',
  'cities-guess',
  'cities-menu',
  'cities-results',
  'flashcards',
  'flashcards-mobile',
  'flashcards-back',
  'flashcards-flags',
  'flashcards-capitals',
  'flashcards-continents',
  'flashcards-search',
  'flashcards-graded',
  'flashcards-score-list',
];

const dialog = (page) => page.locator('dialog[open]');
// The prompt is enabled when the map is drawn and the round has started.
const ready = (page) => page.locator('#country-pill:enabled').waitFor({ timeout: 20_000 });
// Guess with the keyboard event that the map listens for. This does not move
// the focus or the pointer, so the map stays where it is.
const guess = (page, correct) =>
  page.evaluate((correct) => {
    const name = document.getElementById('country-name').textContent;
    const regions = [...document.querySelectorAll('#map-surface [data-country]')];
    const region = regions.find((region) => (region.getAttribute('aria-label') === name) === correct);
    region.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }, correct);
const cardsReady = (page) => page.locator('#front img, #front .top').first().waitFor({ timeout: 20_000 });

const flows = {
  async home({ open, shot }) {
    await shot('home', await open(''), { fullPage: true });
  },
  async homeMobile({ open, shot }) {
    await shot('home-mobile', await open('', MOBILE), { fullPage: true });
  },
  async setup({ open, shot }) {
    const page = await open('');
    await page.locator('#world-button').click();
    await shot('microstates-dialog', dialog(page));
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await page.locator('#cities-button').click();
    await shot('cities-dialog', dialog(page));
  },
  async game({ open, shot }) {
    const page = await open('#/world?microstates=1');
    await ready(page);
    await shot('game', page);
    await guess(page, false);
    await shot('game-incorrect', page);
    await guess(page, true);
    await shot('game-correct', page);
    await page.clock.runFor(2500); // The toast goes away.
    await page.locator('#country-pill').click();
    await shot('game-reveal', page);
    await page.clock.runFor(1500); // The prompt moves on to the next country.
    await page.locator('#menu-button').click();
    await shot('game-menu', dialog(page));
    await page.locator('#menu-reveal-all').click();
    await page.locator('#complete-dialog[open]').waitFor();
    await shot('game-complete', dialog(page));
    await page.locator('#complete-close').click();
    await page.locator('#menu-button').click();
    await shot('game-complete-menu', dialog(page));
  },
  async gameMobile({ open, shot }) {
    const page = await open('#/world?microstates=1', MOBILE);
    await ready(page);
    await shot('game-mobile', page);
    await page.locator('#menu-button').click();
    await shot('game-menu-mobile', page);
  },
  async loadError({ open, shot }) {
    // The map file is missing for this page only.
    const page = await open('#/world?microstates=1', DESKTOP, (page) =>
      page.addInitScript(() => {
        const fetch = window.fetch;
        window.fetch = (url, ...rest) =>
          String(url).endsWith('assets/maps/world.svg') ? Promise.resolve(new Response('', { status: 404 })) : fetch(url, ...rest);
      }),
    );
    await page.locator('#load-error').waitFor();
    await shot('game-load-error', page);
  },
  async cities({ open, shot }) {
    const page = await open('#/cities?scope=world&time=unlimited');
    await ready(page);
    await shot('cities-game', page);
    await page.mouse.click(640, 400);
    await page.locator('#city-form').waitFor();
    await shot('cities-pin', page);
    await page.locator('#city-input').fill('Zzzz');
    await page.locator('#city-input').press('Enter');
    await shot('cities-unknown-name', page);
    await page.locator('#city-input').fill('Paris');
    await page.locator('#city-input').press('Enter');
    await page.locator('#toast.visible').waitFor();
    await shot('cities-guess', page);
    await page.locator('#menu-button').click();
    await shot('cities-menu', dialog(page));
    await page.locator('#menu-finish').click();
    await page.locator('#complete-dialog[open]').waitFor();
    await shot('cities-results', dialog(page));
  },
  async citiesTimed({ open, shot }) {
    const page = await open('#/cities?scope=us&time=2');
    await ready(page);
    await shot('cities-timed', page);
  },
  async flashcards({ open, shot }) {
    const page = await open('flashcards/');
    await cardsReady(page);
    await shot('flashcards', page);
    await page.locator('#card').click();
    await shot('flashcards-back', page);
    await page.locator('#modeSelect').selectOption('flags');
    await shot('flashcards-flags', page);
    await page.locator('#modeSelect').selectOption('capitals');
    await shot('flashcards-capitals', page);
    await page.locator('#continentBtn').click();
    await shot('flashcards-continents', page);
    await page.locator('#continentBtn').click();
    await page.locator('#countrySearch').fill('rw');
    await shot('flashcards-search', page);
    await page.locator('#countrySearch').press('Enter');
    await page.locator('#rightBtn').click();
    await page.clock.runFor(3000); // The grade finishes and the next card is in place.
    await shot('flashcards-graded', page);
    await page.locator('#rightScore').click();
    await shot('flashcards-score-list', dialog(page));
  },
  async flashcardsMobile({ open, shot }) {
    const page = await open('flashcards/', MOBILE);
    await cardsReady(page);
    await shot('flashcards-mobile', page);
  },
};

// A map gets its own states only when its files differ between the two
// revisions, or when one revision does not have it. The build writes the list
// of maps, with a hash of each map's files, to dist/offline-catalog.json.
async function catalog(dir) {
  try {
    const { maps } = JSON.parse(await readFile(join(dir, 'dist/offline-catalog.json'), 'utf8'));
    return new Map(maps.filter((map) => /^[a-z0-9-]{1,40}$/.test(map.id)).map((map) => [map.id, String(map.version)]));
  } catch {
    console.log(`::warning::${dir} has no map catalog. No map gets its own states.`);
    return null;
  }
}
async function changedMaps() {
  const wanted = process.env.SCREENSHOT_MAPS; // 'all', or a list such as 'europe,cities'.
  const [a, b] = [await catalog(resolve(before)), await catalog(resolve(after))];
  if (!a || !b) return [];
  const ids = [...new Set([...b.keys(), ...a.keys()])].filter((id) => id !== 'flashcards');
  if (wanted === 'all') return ids;
  if (wanted) return ids.filter((id) => wanted.split(',').includes(id));
  return ids.filter((id) => a.get(id) !== b.get(id));
}
function mapFlows(ids) {
  const added = {};
  const states = [];
  const region = (id) => async ({ open, shot }) => {
    const page = await open(`#/${id}?microstates=1`);
    await ready(page);
    await shot(`map-${id}`, page);
    await page.locator('#menu-button').click();
    await page.locator('#menu-reveal-all').click();
    await page.locator('#complete-dialog[open]').waitFor();
    await page.locator('#complete-close').click();
    await shot(`map-${id}-revealed`, page);
  };
  const city = (id, scope) => async ({ open, shot }) => {
    const page = await open(`#/cities?scope=${scope}&time=unlimited`);
    await ready(page);
    await shot(`map-${id}`, page);
  };
  for (const id of ids) {
    if (id === 'cities') {
      states.push('map-cities', 'map-cities-us');
      added['map-cities'] = city('cities', 'world');
      added['map-cities-us'] = city('cities-us', 'us');
    } else {
      states.push(`map-${id}`, `map-${id}-revealed`);
      added[`map-${id}`] = region(id);
    }
  }
  return { added, states };
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
};
async function startServer(dir) {
  const root = join(dir, 'dist');
  await readFile(join(root, 'index.html')).catch(() => {
    throw new Error(`${root} has no index.html. Run "npm run build" in ${dir} first.`);
  });
  const server = createServer(async (request, response) => {
    try {
      let path = decodeURIComponent(new URL(request.url, ORIGIN).pathname);
      if (path.endsWith('/')) path += 'index.html';
      const file = resolve(root, '.' + path);
      if (!file.startsWith(root + sep)) throw new Error('Outside the site');
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  server.listen(PORT, '127.0.0.1');
  await Promise.race([
    once(server, 'listening'),
    once(server, 'error').then(([error]) => {
      throw new Error(`The server for ${dir} did not start. Is port ${PORT} free? ${error.message}`);
    }),
  ]);
  return () => new Promise((done) => (server.close(done), server.closeAllConnections()));
}

// Each script file gets its own repeatable sequence of numbers, so the map and
// card order do not depend on how many numbers another script took first.
function seedRandom() {
  const states = new Map();
  Math.random = () => {
    const caller = (new Error().stack.split('\n')[2] ?? '').replace(/(:\d+)+\)?\s*$/, '');
    let state = (states.get(caller) ?? 0x9e3779b9) + 0x6d2b79f5;
    states.set(caller, (state |= 0));
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Capture every state that the revision in dir can reach.
async function capture(browser, dir, allFlows, states) {
  const shots = new Map();
  const stop = await startServer(dir);
  try {
    for (const [name, flow] of Object.entries(allFlows)) {
      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        const found = new Map();
        const contexts = [];
        const open = async (path, device = DESKTOP, prepare) => {
          // The service worker is blocked, so each page comes from the server.
          const context = await browser.newContext({ ...device, reducedMotion: 'reduce', serviceWorkers: 'block' });
          contexts.push(context);
          const page = await context.newPage();
          page.setDefaultTimeout(5000);
          await page.addInitScript(seedRandom);
          // Time moves only in shot() and where a flow asks for it.
          await page.clock.install({ time: TIME });
          await page.clock.pauseAt(TIME);
          await prepare?.(page);
          const response = await page.goto(`${ORIGIN}/${path}`);
          if (!response.ok()) throw new Error(`/${path} gave status ${response.status()}`);
          return page;
        };
        const shot = async (id, target, options = {}) => {
          if (!states.includes(id)) throw new Error('Unknown state: ' + id);
          const page = 'page' in target ? target.page() : target;
          // The home scene loads its textures from a script. A page that
          // leaves a response unread never becomes idle, so the wait has a limit.
          await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
          // A full-page capture also needs the images below the first screen.
          await page.evaluate(async () => {
            // Load each font, then let the page fit its text again.
            await Promise.all([...document.fonts].map((font) => font.load().catch(() => {})));
            await document.fonts.ready;
            window.dispatchEvent(new Event('resize'));
            await Promise.all(
              [...document.images].map((image) => {
                image.loading = 'eager';
                return image.decode().catch(() => {});
              }),
            );
          });
          await page.mouse.move(0, 0);
          // Run the layout work that waits for a frame. A size observer can
          // then ask for one more frame, so do it a second time.
          for (let round = 0; round < 2; round++) {
            await page.clock.runFor(250);
            await page.waitForTimeout(100);
          }
          // A capture during a paint gives a different image. Take the
          // image that two captures in sequence agree on.
          let image, previous;
          for (let i = 0; i < 6 && !(previous && image.equals(previous)); i++) {
            previous = image;
            image = await target.screenshot({ animations: 'disabled', ...options });
          }
          found.set(id, image);
        };
        let error;
        try {
          await flow({ open, shot });
        } catch (e) {
          error = e;
        } finally {
          await Promise.all(contexts.map((context) => context.close()));
        }
        if (error) console.log(`${dir}: ${name}, attempt ${attempt}: ${error.message.split('\n')[0]}`);
        if (!error || attempt === ATTEMPTS) {
          for (const [id, image] of found) shots.set(id, image);
          break;
        }
      }
    }
  } finally {
    await stop();
  }
  return shots;
}

// Chromium does not always give the same anti-aliased pixels at the edge of a
// rounded or rotated layer. Two images are equal when they have the same size
// and at most NOISE_PIXELS pixels differ by more than NOISE_STEP of 255 levels.
const NOISE_PIXELS = 40;
const NOISE_STEP = 8;
async function same(page, a, b) {
  if (a.equals(b)) return true;
  const differing = await page.evaluate(async ({ sources, step }) => {
    const [x, y] = await Promise.all(
      sources.map(async (source) => {
        const image = await createImageBitmap(await (await fetch(source)).blob());
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height);
      }),
    );
    if (x.width !== y.width || x.height !== y.height) return Infinity;
    let count = 0;
    for (let i = 0; i < x.data.length; i += 4) {
      for (let channel = i; channel < i + 4; channel++) {
        if (Math.abs(x.data[channel] - y.data[channel]) <= step) continue;
        count++;
        break;
      }
    }
    return count;
  }, { sources: [a, b].map((image) => 'data:image/png;base64,' + image.toString('base64')), step: NOISE_STEP });
  return differing <= NOISE_PIXELS;
}

const maps = mapFlows(await changedMaps());
const states = [...STATES, ...maps.states];
// SCREENSHOT_FLOWS limits a local run to some flows, such as 'game,cities'.
const only = process.env.SCREENSHOT_FLOWS?.split(',');
const allFlows = Object.fromEntries(Object.entries({ ...flows, ...maps.added }).filter(([name]) => !only || only.includes(name)));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const sides = {
    before: await capture(browser, resolve(before), allFlows, states),
    after: await capture(browser, resolve(after), allFlows, states),
  };
  const comparer = await browser.newPage();
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  const report = [];
  for (const [index, id] of states.entries()) {
    const a = sides.before.get(id),
      b = sides.after.get(id);
    if (!a && !b) {
      if (only) continue;
      console.log(`::warning file=${fileURLToPath(import.meta.url)}::No revision reached the state ${id}`);
      continue;
    }
    if (a && b && (await same(comparer, a, b))) continue;
    report.push(`${id}: ${!a ? 'only after' : !b ? 'only before' : 'changed'}`);
    for (const [side, image] of [
      ['before', a],
      ['after', b],
    ]) {
      if (!image) continue;
      await mkdir(join(output, side), { recursive: true });
      await writeFile(join(output, side, `${String(index + 1).padStart(3, '0')}-${id}.png`), image);
    }
  }
  // The file also keeps the artifact from being empty.
  await writeFile(join(output, 'changed.txt'), report.map((line) => line + '\n').join(''));
  console.log(report.length ? 'Changed states:\n  ' + report.join('\n  ') : 'No changed states');
} finally {
  await browser.close();
}
