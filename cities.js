// Cities map rules, independent of the DOM: name matching, projection and scoring.
export const THRESHOLD_MILES = 100;
export const TIME_MODES = { 2: 120, 5: 300, unlimited: 0 };
export const SCOPES = ['world', 'us'];
export const LOW_TIME_SECONDS = 30;

// Miller cylindrical, identical to scripts/projection.mjs (tests compare them).
export const WORLD_WIDTH = 3600;
const radius = WORLD_WIDTH / (2 * Math.PI);
const northing = phi => radius * 1.25 * Math.asinh(Math.tan(.8 * phi));
export const WORLD_HEIGHT = +(2 * northing(Math.PI / 2)).toFixed(3);
const rad = Math.PI / 180;
export const wrapLongitude = lon => ((lon + 180) % 360 + 360) % 360 - 180;
export function projectCity(lon, lat) {
  const phi = Math.max(-90, Math.min(90, lat)) * rad;
  return [(lon + 180) * WORLD_WIDTH / 360, Math.max(0, Math.min(WORLD_HEIGHT, WORLD_HEIGHT / 2 - northing(phi)))];
}
// Map space to degrees. Points on a neighboring wrapped world, or in the open
// space above or below the map, fold back onto the globe.
export function unproject(x, y) {
  const n = WORLD_HEIGHT / 2 - Math.max(0, Math.min(WORLD_HEIGHT, y));
  return [wrapLongitude(x * 360 / WORLD_WIDTH - 180), Math.atan(Math.sinh(n / (radius * 1.25))) / .8 / rad];
}
export const miller = {
  wrapWidth: WORLD_WIDTH,
  project: (lon, lat) => projectCity(lon, lat),
  unproject: (x, y) => y < 0 || y > WORLD_HEIGHT ? null : unproject(x, y),
};

// Spherical Albers equal-area (as in the U.S. States map), with its inverse.
export function albers(center, parallels) {
  const n = (Math.sin(parallels[0] * rad) + Math.sin(parallels[1] * rad)) / 2;
  const c = Math.cos(parallels[0] * rad) ** 2 + 2 * n * Math.sin(parallels[0] * rad);
  return {
    forward([lon, lat]) {
      const delta = wrapLongitude(lon - center);
      const r = Math.sqrt(c - 2 * n * Math.sin(lat * rad)) / n;
      return [r * Math.sin(n * delta * rad), r * Math.cos(n * delta * rad)];
    },
    inverse([x, y]) {
      const r = Math.hypot(x, y);
      const lat = Math.asin(Math.max(-1, Math.min(1, (c - (r * n) ** 2) / (2 * n)))) / rad;
      return [wrapLongitude(center + Math.atan2(x, y) / n / rad), lat];
    },
  };
}
// Several Albers frames on one sheet (lower 48 plus Alaska, Hawaii and Puerto
// Rico insets). Each inset: { id, center, parallels, scale, origin, box, regions }.
// A place projects into the first inset whose lon/lat regions contain it (the
// last inset is the fallback); a tap maps back through the inset box it is in.
export function insetProjection(insets) {
  const frames = insets.map(inset => ({ ...inset, albers: albers(inset.center, inset.parallels) }));
  const contains = ([x, y, w, h], px, py) => px >= x && px <= x + w && py >= y && py <= y + h;
  return {
    wrapWidth: 0,
    project(lon, lat) {
      const frame = frames.find(f => f.regions.some(([w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n)) ?? frames.at(-1);
      const [x, y] = frame.albers.forward([lon, lat]);
      return [frame.origin[0] + x * frame.scale, frame.origin[1] + y * frame.scale];
    },
    unproject(x, y) {
      const frame = frames.find(f => contains(f.box, x, y));
      return frame ? frame.albers.inverse([(x - frame.origin[0]) / frame.scale, (y - frame.origin[1]) / frame.scale]) : null;
    },
  };
}
export const projectionFor = manifest => manifest.insets ? insetProjection(manifest.insets) : miller;

export function distanceMiles(lat1, lon1, lat2, lon2) {
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Case, accents, punctuation, spacing and common abbreviations do not matter:
// "SAO PAULO", "São Paulo" and "Sao-Paulo" match, as do "St. Louis" and "Saint Louis".
const letters = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h' };
const words = { st: 'saint', ste: 'sainte', mt: 'mount', ft: 'fort' };
export function cityKey(text) {
  return String(text).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[ßæœøłđðþıħ]/g, c => letters[c])
    .replace(/['’`ʻʼ]/g, '')
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => words[w] ?? w).join('');
}

export class CityIndex {
  constructor(places) {
    if (places?.version !== 1 || !Array.isArray(places.cities) || !places.cities.length) throw new Error('Invalid city list');
    this.cities = places.cities.map(([id, name, where, lat, lon, population]) => ({ id, name, where, lat, lon, population }));
    this.byKey = new Map();
    places.cities.forEach(([, name, , , , , alternates], index) => {
      for (const key of new Set([name, ...(alternates ? alternates.split('|') : [])].map(cityKey))) {
        if (!key) continue;
        if (!this.byKey.has(key)) this.byKey.set(key, []);
        this.byKey.get(key).push(index);
      }
    });
  }
  // Many names repeat (Springfield, San José, Córdoba): pick the namesake
  // closest to where the player clicked.
  match(text, lat, lon) {
    let best = null;
    for (const index of this.byKey.get(cityKey(text)) ?? []) {
      const city = this.cities[index];
      const distance = distanceMiles(lat, lon, city.lat, city.lon);
      if (!best || distance < best.distance) best = { city, distance };
    }
    return best;
  }
}

export class CitiesRound {
  constructor(index, threshold = THRESHOLD_MILES) {
    this.index = index;
    this.threshold = threshold;
    this.found = new Set();
    this.missed = new Set();
    this.guesses = [];
  }
  // Unknown names and cities already guessed are not scored. A city gets one
  // guess per round: found or missed, it cannot be guessed again. Every scored
  // guess, near or far, counts toward the average distance.
  guess(text, lon, lat) {
    const match = this.index.match(text, lat, lon);
    if (!match) return { status: 'unknown' };
    const { city, distance } = match;
    if (this.found.has(city.id) || this.missed.has(city.id))
      return { status: 'duplicate', city, distance, found: this.found.has(city.id) };
    const status = distance <= this.threshold ? 'hit' : 'miss';
    (status === 'hit' ? this.found : this.missed).add(city.id);
    this.guesses.push({ id: city.id, distance, status });
    return { status, city, distance };
  }
  get count() { return this.found.size; }
  get misses() { return this.guesses.length - this.found.size; }
  get averageDistance() {
    return this.guesses.length ? this.guesses.reduce((sum, g) => sum + g.distance, 0) / this.guesses.length : null;
  }
  // Average distance of the cities found (each within the threshold).
  get foundDistance() {
    const hits = this.guesses.filter(g => g.status === 'hit');
    return hits.length ? hits.reduce((sum, g) => sum + g.distance, 0) / hits.length : null;
  }
  // (found − failed guesses) × ((100 − average found distance) / 25): failed
  // guesses cancel finds, and precision scales the result slightly (×4 for
  // pinpoint finds, ×0 at the 100-mile limit). No finds: nothing to scale, 0.
  get score() {
    const distance = this.foundDistance;
    if (distance === null) return 0;
    return Math.round((this.count - this.misses) * ((THRESHOLD_MILES - distance) / 25) * 10) / 10;
  }
}

export const formatMiles = miles => miles === null ? '—'
  : `${miles < 10 ? miles.toFixed(1) : Math.round(miles).toLocaleString('en-US')} mi`;
export const formatClock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
