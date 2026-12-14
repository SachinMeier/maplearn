// Cities map: tap a spot, name the city there, and score by distance.
import { CityIndex, CitiesRound, LOW_TIME_SECONDS, formatMiles, formatClock } from './cities.js';
import { wrapX, nearestX } from './wrapped-map.js';

const NS = 'http://www.w3.org/2000/svg';
const $ = id => document.getElementById(id);
const node = (name, attributes) => {
  const element = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};
// A zero-length, round-capped, non-scaling stroke is a dot of constant screen
// size at every zoom level; a white halo keeps it legible on land and water.
const dot = (x, y, kind) => {
  const group = node('g', { class: `city-dot ${kind}` });
  for (const part of ['halo', 'core']) group.append(node('path', { class: part, d: `M${x},${y}h0` }));
  return group;
};
// Mouse pointer: a pushpin drawn as the real cursor image, so the system moves
// it with no lag and the user's own pointer speed. Its needle tip is the
// hotspot. It leans while hovering; pressing plays a few quick frames that
// straighten it and push it into the map. Each frame bakes the rotation in.
export const PIN_TIP = [14, 44];
const pinFrame = (angle, sink = 0) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${1.6 - sink * .4}" dy="${2.2 - sink * .6}" stdDeviation="${1.1 - sink * .25}" flood-opacity=".38"/></filter></defs><g filter="url(#s)" transform="rotate(${angle} 14 44) translate(-6 ${6 + sink})"><path d="M20 24.5V${38 - sink}" stroke="#5b636a" stroke-width="1.8" stroke-linecap="round"/><path fill="#a8282c" d="M11 24.5c0-1.9 4-3 9-3s9 1.1 9 3-4 2.6-9 2.6-9-.7-9-2.6Z"/><path fill="#cf3a3d" d="M15.6 22.6 17 12.4h6l1.4 10.2c-1.2.6-2.6.8-4.4.8s-3.2-.2-4.4-.8Z"/><path fill="#e04b4e" stroke="#a8282c" stroke-width=".8" d="M12.5 9.4C12.5 7.2 15.9 5.5 20 5.5s7.5 1.7 7.5 3.9-3.4 3.6-7.5 3.6-7.5-1.4-7.5-3.6Z"/><path d="M16 8.6c.8-.9 2.3-1.4 4-1.5" fill="none" stroke="#ffd2d2" stroke-width="1.2" stroke-linecap="round" opacity=".8"/></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${PIN_TIP[0]} ${PIN_TIP[1]}, crosshair`;
};
// Resting, then the press frames; release plays them back in reverse.
export const PIN_FRAMES = [pinFrame(32), pinFrame(22, .8), pinFrame(12, 1.6), pinFrame(6, 2.2)];
const FRAME_MS = 24;

export class CitiesSession {
  // The marks layer must exist before the viewport wraps the map, so that the
  // neighboring worlds mirror it. projection: miller or insetProjection (cities.js).
  constructor(svg, places, projection, { seconds, toast, announce, onEnd }) {
    this.round = new CitiesRound(new CityIndex(places));
    this.projection = projection;
    this.seconds = seconds;
    this.toast = toast; this.announce = announce; this.onEnd = onEnd;
    this.layer = svg.appendChild(node('g', { class: 'city-marks', 'aria-hidden': 'true' }));
    this.ended = false; this.pending = null;
    this.abort = new AbortController();
    const signal = this.abort.signal;
    $('city-form').addEventListener('submit', event => { event.preventDefault(); this.submit(); }, { signal });
    $('city-cancel').addEventListener('click', () => this.cancel(), { signal });
    $('city-input').addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); this.cancel(); }
    }, { signal });
    $('city-input').addEventListener('input', () => { $('city-error').textContent = ''; }, { signal });
    this.svg = svg;
    this.frame = 0;
    this.setPinFrame(0);
    $('game').classList.add('cities-pinning');
    svg.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch' && event.button === 0) this.animatePin(PIN_FRAMES.length - 1);
    }, { signal });
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => this.animatePin(0), { signal });
  }
  setPinFrame(index) {
    this.frame = index;
    this.svg.style.setProperty('--pin-cursor', PIN_FRAMES[index]);
    this.svg.dataset.pinFrame = String(index);
  }
  // Step one frame at a time toward the target (pressed or resting).
  animatePin(target) {
    clearTimeout(this.pinTimer);
    const step = () => {
      if (this.frame === target) return;
      this.setPinFrame(this.frame + Math.sign(target - this.frame));
      if (this.frame !== target) this.pinTimer = setTimeout(step, FRAME_MS);
    };
    step();
  }
  start() {
    this.startedAt = Date.now();
    this.timer = setInterval(() => this.tick(), 250);
    this.render();
  }
  get remaining() { return Math.max(0, this.seconds - (Date.now() - this.startedAt) / 1000); }
  tick() {
    if (this.seconds && this.remaining <= 0) this.finish();
    else this.render();
  }
  render() {
    const { count, misses } = this.round;
    $('country-name').textContent = this.ended ? 'Complete' : this.pending ? 'Name this city' : 'Tap where a city is';
    $('country-pill').setAttribute('aria-label', $('country-name').textContent);
    const found = `${count} found`;
    if (this.seconds && !this.ended) {
      const seconds = Math.ceil(this.remaining);
      const clock = document.createElement('span');
      clock.className = `city-clock${seconds <= LOW_TIME_SECONDS ? ' low' : ''}`;
      clock.textContent = formatClock(seconds);
      $('progress').replaceChildren(clock, ` · ${found}`);
    } else $('progress').textContent = found;
    $('menu-correct').textContent = count;
    $('menu-incorrect').textContent = misses;
  }
  tap(x, y) {
    if (this.ended || document.querySelector('dialog[open]')) return;
    // Open space beyond the map, or between US insets, is not on the globe.
    const point = this.projection.unproject(x, y);
    if (!point) return;
    this.pending?.marker.remove();
    if (this.projection.wrapWidth) x = wrapX(x, this.projection.wrapWidth);
    const marker = dot(x, y, 'guess pending');
    this.layer.append(marker);
    this.pending = { x, y, lon: point[0], lat: point[1], marker };
    $('city-error').textContent = '';
    $('city-form').hidden = false;
    $('city-input').focus({ preventScroll: true });
    $('city-input').select();
    this.render();
  }
  focus() {
    if (this.ended) return;
    if (this.pending) $('city-input').focus({ preventScroll: true });
    else this.toast('hint', 'Tap the map where a city is');
  }
  cancel() {
    this.pending?.marker.remove();
    this.pending = null;
    $('city-form').hidden = true;
    $('city-input').value = '';
    $('city-error').textContent = '';
    this.render();
  }
  submit() {
    const text = $('city-input').value.trim();
    if (!this.pending || this.ended || !text) return;
    const { x, y, lon, lat } = this.pending;
    const result = this.round.guess(text, lon, lat);
    if (result.status === 'unknown') {
      // Keep the pin and the typed name so a typo is quick to fix.
      $('city-error').textContent = `“${text}” isn’t one of the ${this.round.index.cities.length.toLocaleString('en-US')} cities`;
      $('city-input').select();
      return;
    }
    const { city, distance } = result;
    const label = `${city.name}, ${city.where}`;
    if (result.status === 'duplicate') {
      $('city-error').textContent = result.found ? `Already found ${city.name}` : `Already guessed ${city.name} this round`;
      $('city-input').select();
      return;
    }
    this.cancel();
    this.draw(x, y, city, result.status);
    const message = result.status === 'hit' ? `${label} · ${formatMiles(distance)}` : `${label} is ${formatMiles(distance)} away`;
    this.toast(result.status === 'hit' ? 'correct' : 'incorrect', message);
    this.announce(message);
  }
  draw(x, y, city, status) {
    const [cityX, cityY] = this.projection.project(city.lon, city.lat);
    // Across the date line, draw toward the copy of the city nearest the pin.
    const { wrapWidth } = this.projection;
    const targetX = wrapWidth ? nearestX(cityX, x, wrapWidth) : cityX;
    const mark = node('g', { class: `city-mark ${status}`, 'data-city': city.id });
    mark.append(node('path', { class: 'city-line', d: `M${x},${y}L${targetX},${cityY}` }),
      dot(x, y, 'guess'), dot(targetX, cityY, 'actual'));
    this.layer.append(mark);
    // Only cities found within the threshold stay on the map.
    if (status === 'miss') setTimeout(() => mark.classList.add('fading'), 1800);
    if (status === 'miss') setTimeout(() => mark.remove(), 2600);
  }
  finish() {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.timer);
    this.cancel();
    clearTimeout(this.pinTimer);
    $('game').classList.remove('cities-pinning');
    const { count, misses, averageDistance, foundDistance, score } = this.round;
    this.render();
    this.onEnd({ count, guesses: count + misses, score, averageDistance: formatMiles(averageDistance),
      foundDistance: formatMiles(foundDistance), timed: this.seconds > 0 && this.remaining <= 0 });
  }
  destroy() {
    clearInterval(this.timer);
    this.abort.abort();
    this.pending = null;
    clearTimeout(this.pinTimer);
    $('game').classList.remove('cities-pinning');
    $('city-form').hidden = true;
    $('city-input').value = '';
    $('city-error').textContent = '';
  }
}
