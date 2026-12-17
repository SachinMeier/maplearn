import { retainTerritories } from './territories.js';
import { addDownloadControl, initializeDownloads } from './offline.js';
import { Game } from './game.js';
import { MapViewport } from './viewport.js';
import { maps } from './maps.js';
import { TownLabels } from './town-labels.js';
import { RegionTitles } from './region-titles.js';
import { CitiesSession } from './cities-mode.js';
import { TIME_MODES, SCOPES, projectionFor } from './cities.js';

const $ = id => document.getElementById(id);
let game, viewport, townLabels, regionTitles;
let selectedMap = maps[0];
const mapCache = new Map();
// Cities variants are cached as "cities:world" and "cities:us".
window.addEventListener('offline-map-changed', ({ detail }) => {
  for (const key of [...mapCache.keys()]) if (key === detail.id || key.startsWith(`${detail.id}:`)) mapCache.delete(key);
});
let includeMicrostates = true;
let locked = false, generation = 0, toastTimer, advanceTimer;
let completionShown = false;
let regions = new Map();
let progressKey;
// The Cities map plays differently: pin a spot, name the city, beat the clock.
let cities = null, cityTime = 'unlimited', cityScope = 'world';
try { if (SCOPES.includes(localStorage.getItem('maplearn.cityScope'))) cityScope = localStorage.getItem('maplearn.cityScope'); } catch { /* Storage is optional. */ }

try { includeMicrostates = localStorage.getItem('maplearn.includeMicrostates') !== 'false'; } catch { /* Storage is optional. */ }

// A finished round is not kept: reopening the map starts a fresh one rather
// than showing the completion dialog again.
function saveProgress() {
  try {
    if (game.done) localStorage.removeItem(progressKey);
    else localStorage.setItem(progressKey, JSON.stringify(game.snapshot()));
  } catch { /* Storage is optional. */ }
}
// Leaving for home abandons the round; only a reload or a direct switch to
// another map resumes it.
function discardProgress() {
  if (!progressKey) return;
  try { localStorage.removeItem(progressKey); } catch { /* Storage is optional. */ }
  progressKey = null;
}

function closeDialogs() { document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close()); }
function clearFeedback() {
  clearTimeout(toastTimer); clearTimeout(advanceTimer);
  $('toast').className = 'toast'; $('toast').textContent = '';
}
function showToast(result, text) {
  clearTimeout(toastTimer);
  $('toast').textContent = text ?? (result === 'correct' ? 'Correct' : 'Incorrect');
  $('toast').className = `toast visible ${result}`;
  toastTimer = setTimeout(() => { $('toast').classList.remove('visible'); }, 2000);
}
function updateScores() {
  $('progress').textContent = `${game.completed.size} / ${game.total}`;
  for (const kind of ['correct', 'incorrect', 'reveals']) {
    $(`menu-${kind}`).textContent = game[kind];
    $(`final-${kind}`).textContent = game[kind];
  }
}
function updatePrompt() {
  updateScores();
  updateMenu();
  $('country-name').textContent = game.current?.name ?? 'Complete';
  $('country-pill').disabled = locked;
  $('country-pill').setAttribute('aria-label', game.current ? `Reveal ${game.current.name}` : 'Complete');
  if (game.done) setCompletionPrompt();
  $('game-announcement').textContent = game.current ? `${game.current.name}. ${game.completed.size} of ${game.total}.` : 'Map complete.';
  if (game.done && !completionShown) {
    completionShown = true;
    openCompletion();
  }
}
function mark(code, result, updateTitles = true) {
  for (const region of regions.get(code) ?? []) {
    region.classList.add('solved');
    if (result === 'revealed') region.classList.add('revealed');
  }
  townLabels?.show(code);
  regionTitles?.show(code, updateTitles);
}
function guess(code) {
  if (!game || locked || document.querySelector('dialog[open]')) return;
  // Checked shapes are now also an exploration affordance, especially for
  // small names on touch screens. Inspecting one must not count as a mistake.
  if (game.completed.has(code)) { regionTitles?.interact(code); return; }
  const result = game.guess(code);
  if (result === 'ignored') return;
  saveProgress();
  if (result === 'correct') mark(code, result);
  showToast(result);
  updatePrompt();
}
function reveal() {
  if (!game || locked || game.done) return;
  clearFeedback();
  locked = true;
  const code = game.reveal();
  saveProgress();
  const focusDuration = viewport.focus(regions.get(code)[0]);
  mark(code, 'revealed');
  updateScores();
  $('country-pill').disabled = true;
  updateMenu();
  const currentGeneration = generation;
  advanceTimer = setTimeout(() => {
    if (generation !== currentGeneration) return;
    locked = false;
    updatePrompt();
  }, Math.max(700, focusDuration + 350));
}

function updateMenu() {
  const citiesMode = selectedMap.mode === 'cities';
  const done = Boolean(game?.done || cities?.ended);
  for (const id of ['menu-reveal', 'menu-reveal-all']) {
    $(id).hidden = citiesMode || done;
    $(id).disabled = locked || !game || done;
  }
  $('menu-restart').hidden = !done;
  $('menu-finish').hidden = !citiesMode || done;
}
function revealAll() {
  if (!game || locked || game.done) return;
  clearFeedback();
  const codes = game.revealAll();
  saveProgress();
  for (const code of codes) mark(code, 'revealed', false);
  regionTitles?.update();
  viewport.reset();
  updatePrompt();
}
function setCompletionPrompt() {
  $('country-pill').title = 'View scores';
  $('country-pill').setAttribute('aria-label', 'Complete');
  $('reveal-hint').textContent = 'View your scores, return home, or retry this map.';
}
function openCompletion() {
  closeDialogs(); $('complete-dialog').showModal();
}
function showCityResults({ count, guesses, score, averageDistance, foundDistance, timed }) {
  $('final-score').textContent = score.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  $('final-found-distance').textContent = foundDistance;
  updateMenu();
  $('final-found').textContent = count;
  $('final-average').textContent = averageDistance;
  $('final-guesses').textContent = guesses;
  $('complete-title').textContent = timed ? 'Time’s up' : 'Finished';
  setCompletionPrompt();
  openCompletion();
}
function closeCompletion() {
  $('complete-dialog').close();
  $('menu-button').focus({ preventScroll: true });
}

async function startGame({ restart = false } = {}) {
  const map = selectedMap;
  const microstates = map.microstates === false || includeMicrostates;
  const key = `maplearn.progress.${map.id}.microstates-${microstates ? '1' : '0'}`;
  const currentGeneration = ++generation;
  closeDialogs(); clearFeedback(); viewport?.destroy(); viewport = null;
  townLabels?.destroy(); townLabels = null;
  regionTitles?.destroy(); regionTitles = null;
  cities?.destroy(); cities = null;
  game = null; locked = true; completionShown = false; progressKey = null;
  const citiesMode = map.mode === 'cities';
  $('menu-reveals-score').hidden = citiesMode;
  updateMenu();
  $('final-country-scores').hidden = citiesMode; $('final-city-scores').hidden = !citiesMode;
  $('complete-title').textContent = 'Congratulations';
  $('map-note').textContent = 'Placeholder map';
  $('home').hidden = true; $('game').hidden = false;
  $('map-surface').replaceChildren(); $('load-error').hidden = true;
  $('country-name').textContent = 'Loading…'; $('progress').textContent = '0 / 0';
  $('country-pill').disabled = true;
  $('map-note').hidden = true;
  const variant = citiesMode ? map.variants[cityScope] : null;
  const title = variant ? `${map.name}: ${variant.name}` : map.name;
  document.title = `${title} · Terra Cognita`;
  $('menu-title').textContent = title;
  $('country-pill').title = citiesMode ? 'Name the pinned city' : `Reveal ${map.unit ?? 'country'}`;
  $('reveal-hint').textContent = citiesMode ? 'Tap the map where a city is, then type its name.'
    : `Reveal and check off the current ${map.unit ?? 'country'}.`;
  $('game').setAttribute('aria-label', `${title} map game`);
  const cacheKey = variant ? `${map.id}:${cityScope}` : map.id;
  try {
    if (!mapCache.has(cacheKey)) {
      const files = variant ? [variant.places, variant.svg, variant.manifest] : [map.countries, map.svg, map.svg.replace('.svg', '.manifest.json')];
      const responses = await Promise.all(files.map(file => fetch(file)));
      if (responses.some(response => !response.ok)) throw new Error('Map files unavailable');
      const [countries, mapSource, manifest] = await Promise.all([responses[0].json(), responses[1].text(), responses[2].json()]);
      mapCache.set(cacheKey, { countries, mapSource, manifest });
    }
    if (generation !== currentGeneration) return;
    const { countries, mapSource, manifest } = mapCache.get(cacheKey);
    const doc = new DOMParser().parseFromString(mapSource, 'image/svg+xml');
    if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') throw new Error('Invalid map SVG');
    const svg = document.importNode(doc.documentElement, true);
    // Native SVG tooltips would disclose the quiz answers on hover.
    // Accessible region names are assigned separately below.
    svg.querySelectorAll('title').forEach(title => title.remove());
    svg.querySelectorAll('[title]').forEach(element => element.removeAttribute('title'));
    svg.removeAttribute('title');
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('role', 'group');
    if (citiesMode) {
      cities = new CitiesSession(svg, countries, projectionFor(manifest), { seconds: TIME_MODES[cityTime], toast: showToast,
        announce: text => { $('game-announcement').textContent = text; }, onEnd: showCityResults });
      $('map-surface').append(svg);
      viewport = new MapViewport(svg, () => {}, map.focus, (x, y) => cities?.tap(x, y));
      locked = false;
      $('country-pill').disabled = false;
      cities.start();
      svg.focus({ preventScroll: true });
      return;
    }
    retainTerritories(svg, countries, microstates);
    regions = new Map();
    const lookup = new Map(countries.map(country => [country.code, country]));
    for (const region of svg.querySelectorAll('[data-country]')) {
      const country = lookup.get(region.dataset.country);
      if (!country || (!microstates && country.microstate)) { region.remove(); continue; }
      region.setAttribute('role', 'button'); region.setAttribute('tabindex', '0');
      region.setAttribute('aria-label', country.name);
      const anchor = (manifest.regions ?? manifest.countries)?.[country.code]?.anchor;
      if (anchor?.length === 2) region.dataset.focusAnchor = anchor.join(' ');
      const entries = regions.get(country.code) ?? [];
      entries.push(region); regions.set(country.code, entries);
    }
    game = new Game(countries, microstates);
    if (!restart) {
      try { game.restore(JSON.parse(localStorage.getItem(key))); } catch { /* Missing or unavailable saves start fresh. */ }
      // Older versions kept finished rounds; those start over too.
      if (game.done) game = new Game(countries, microstates);
    }
    if (game.countries.some(country => !regions.has(country.code))) throw new Error('Missing country geometry');
    $('map-surface').append(svg);
    $('map-note').hidden = svg.dataset.placeholder !== 'true';
    await document.fonts.ready;
    if (generation !== currentGeneration) return;
    if (!map.solvedTownLabels) {
      const metadata = manifest.regions ?? manifest.countries;
      regionTitles = new RegionTitles(svg, game.countries.map(country => ({
        ...metadata[country.code], ...country, element: regions.get(country.code)[0],
      })), { unit: Math.max(manifest.viewBox[2], manifest.viewBox[3]) / 1100 });
    }
    // Construct titles before wrapping: the neighboring worlds then reference
    // this same live layer, including labels added later by guesses/reveals.
    viewport = new MapViewport(svg, guess, map.focus);
    if (map.solvedTownLabels) townLabels = new TownLabels(svg, map.townLabelPositions, { baseScale: () => viewport.baseScale });
    for (const [code, result] of game.completed) mark(code, result, false);
    regionTitles?.update();
    progressKey = key;
    saveProgress();
    locked = false;
    updatePrompt();
    $('country-pill').focus({ preventScroll: true });
  } catch (error) {
    if (generation !== currentGeneration) return;
    console.error(error);
    mapCache.delete(cacheKey);
    game = null;
    $('country-name').textContent = map.name;
    $('load-error').hidden = false;
  }
}
function showHome(focus) {
  discardProgress();
  generation++; clearFeedback(); closeDialogs(); viewport?.destroy(); viewport = null; game = null;
  townLabels?.destroy(); townLabels = null;
  regionTitles?.destroy(); regionTitles = null;
  cities?.destroy(); cities = null;
  $('map-surface').replaceChildren();
  $('game').hidden = true; $('home').hidden = false;
  document.title = 'Terra Cognita';
  if (focus) $('world-button').focus({ preventScroll: true });
}
function navigate() {
  const [path, query = ''] = location.hash.slice(1).split('?');
  const map = maps.find(map => path === `/${map.id}`);
  if (map?.mode === 'cities') {
    selectedMap = map;
    const params = new URLSearchParams(query);
    const time = params.get('time');
    if (SCOPES.includes(params.get('scope'))) cityScope = params.get('scope');
    // A link without a time limit asks for one before the round starts.
    if (!Object.hasOwn(TIME_MODES, time ?? '')) { showHome(false); openCitiesDialog(); return; }
    cityTime = time;
    startGame();
  } else if (map) {
    selectedMap = map;
    const preference = new URLSearchParams(query).get('microstates');
    if (preference !== null) includeMicrostates = preference !== '0';
    startGame();
  } else showHome(Boolean(path));
}
function chooseMicrostates(value) {
  includeMicrostates = value;
  try { localStorage.setItem('maplearn.includeMicrostates', String(value)); } catch { /* Storage is optional. */ }
  $('setup-dialog').close();
  location.hash = `/${selectedMap.id}?microstates=${value ? '1' : '0'}`;
}
for (const map of maps) {
  const button = document.createElement('button');
  button.id = `${map.id}-button`;
  button.className = 'map-card';
  button.innerHTML = `<img class="thumbnail" src="assets/royal/thumbnails/${map.id}.svg" alt="" loading="lazy"><span class="card-name">${map.name}</span>`;
  button.addEventListener('click', () => {
    selectedMap = map;
    if (map.mode === 'cities') { openCitiesDialog(); return; }
    if (map.microstates === false) { location.hash = `/${map.id}`; return; }
    $('setup-dialog').showModal();
    $(includeMicrostates ? 'with-microstates' : 'without-microstates').focus();
  });
  const section = map.id === 'world' ? 'world' : ['continents', 'us'].includes(map.category) ? map.category : 'other';
  const card = document.createElement('div');
  card.className = 'map-download-card';
  card.append(button);
  addDownloadControl(card, map);
  const options = $(`${section}-options`);
  options.append(card);
}
const flashcards = $('flashcards-card');
$('other-options').append(flashcards);
addDownloadControl(flashcards, { id: 'flashcards', name: 'Flashcards' });

for (const toggle of document.querySelectorAll('.section-toggle')) {
  const options = $(toggle.getAttribute('aria-controls'));
  const count = toggle.querySelector('.section-count');
  count.textContent = ` (${options.querySelectorAll('.map-download-card').length})`;
  toggle.addEventListener('click', () => {
    const collapsed = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!collapsed));
    options.hidden = collapsed;
    count.hidden = !collapsed;
  });
}
$('with-microstates').addEventListener('click', () => chooseMicrostates(true));
$('without-microstates').addEventListener('click', () => chooseMicrostates(false));
$('country-pill').addEventListener('click', () => {
  if (game?.done || cities?.ended) openCompletion();
  else if (cities) cities.focus();
  else reveal();
});
// The Cities setup: where (World or US), then how long, which starts the round.
function chooseScope(scope) {
  cityScope = scope;
  try { localStorage.setItem('maplearn.cityScope', scope); } catch { /* Storage is optional. */ }
  for (const button of document.querySelectorAll('[data-scope]')) button.setAttribute('aria-checked', String(button.dataset.scope === scope));
}
function openCitiesDialog() {
  chooseScope(cityScope);
  $('time-dialog').showModal();
}
for (const button of document.querySelectorAll('[data-scope]')) button.addEventListener('click', () => chooseScope(button.dataset.scope));
for (const button of document.querySelectorAll('[data-time]')) button.addEventListener('click', () => {
  $('time-dialog').close();
  location.hash = `/${selectedMap.id}?scope=${cityScope}&time=${button.dataset.time}`;
});
$('menu-restart').addEventListener('click', () => { $('menu-dialog').close(); startGame({ restart: true }); });
$('menu-finish').addEventListener('click', () => { $('menu-dialog').close(); cities?.finish(); });
$('menu-button').addEventListener('click', () => { updateMenu(); $('menu-dialog').showModal(); });
$('menu-reveal').addEventListener('click', () => { $('menu-dialog').close(); reveal(); });
$('menu-reveal-all').addEventListener('click', () => { $('menu-dialog').close(); revealAll(); });
$('retry-button').addEventListener('click', () => startGame({ restart: true }));
$('reload-button').addEventListener('click', startGame);
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => $(button.dataset.close).close()));
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', event => {
    if (dialog.id === 'complete-dialog' || event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
}
$('complete-close').addEventListener('click', closeCompletion);
$('complete-dialog').addEventListener('cancel', event => { event.preventDefault(); closeCompletion(); });
window.addEventListener('hashchange', navigate);
navigate();

initializeDownloads();
