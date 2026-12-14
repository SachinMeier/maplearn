// Offline maintenance only. The app imports the resulting literal color tables;
// it never reads border topology or runs this solver when opening a map.
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { maps } from '../maps.js';
import { territoryOwners } from '../territories.js';
const root = new URL('../', import.meta.url);
const palette = ['#dfbd4f', '#8eb395', '#dba0a8', '#b4a2c9'];
const read = path => readFile(new URL(path, root), 'utf8');
const countryMaps = new Set(['world', 'north-america', 'south-america', 'europe', 'africa', 'asia', 'oceania']);
const graphs = new Map(), namespaces = new Map();
const addEdge = (graph, a, b) => {
  if (a === b || !graph.has(a) || !graph.has(b)) return;
  graph.get(a).add(b); graph.get(b).add(a);
};
for (const map of maps) {
  if (map.mode === 'cities' || map.solvedTownLabels || ['world-waters', 'europe-rivers'].includes(map.id)) continue;
  const namespace = countryMaps.has(map.id) ? 'world' : map.id;
  namespaces.set(map.id, namespace);
  const roster = JSON.parse(await read(map.countries));
  if (!graphs.has(namespace)) graphs.set(namespace, new Map());
  const graph = graphs.get(namespace);
  for (const { code } of roster) if (!graph.has(code)) graph.set(code, new Set());
  const svg = await read(map.svg);
  const edges = [...svg.matchAll(/<path class="border-mesh"[^>]*data-border-owners="([^"]+)"[^>]* d="([^"]+)"/g)]
    .filter(([, , d]) => d.includes('L')).map(([, owners]) => owners.split(' ')).filter(owners => owners.length === 2);
  for (const [a, b] of edges) addEdge(graph, a, b);
  // Omitted dependencies inherit the parent country's color in gameplay.
  // Include those effective adjacencies in the ONE shared country assignment.
  const playable = new Set(roster.filter(c => !c.microstate).map(c => c.code));
  const visibleOwner = code => playable.has(code) ? code : playable.has(territoryOwners[code]) ? territoryOwners[code] : null;
  for (const [a, b] of edges) addEdge(graph, visibleOwner(a), visibleOwner(b));
}
function fourColor(graph) {
  const assignment = new Map();
  const codes = [...graph.keys()].sort();
  // Preserve the previous palette where possible without retaining conflicts.
  const preferred = code => [...code].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 3;
  function solve() {
    if (assignment.size === graph.size) return true;
    let selected, forbidden, priority = -1;
    for (const code of codes) {
      if (assignment.has(code)) continue;
      const colors = new Set([...graph.get(code)].filter(n => assignment.has(n)).map(n => assignment.get(n)));
      if (colors.size === 4) return false;
      const rank = colors.size * (graph.size + 1) + graph.get(code).size;
      if (rank > priority) { selected = code; forbidden = colors; priority = rank; }
    }
    const order = [preferred(selected), ...[0, 1, 2, 3].filter(c => c !== preferred(selected))];
    for (const color of order) {
      if (forbidden.has(color)) continue;
      assignment.set(selected, color);
      if (solve()) return true;
      assignment.delete(selected);
    }
    return false;
  }
  assert(solve(), 'The current adjacency graph has no four-color assignment');
  for (const [a, neighbors] of graph) for (const b of neighbors) assert.notEqual(assignment.get(a), assignment.get(b), `${a} / ${b}`);
  return Object.fromEntries(codes.map(code => [code, palette[assignment.get(code)]]));
}
let output = '// Generated offline by scripts/generate-atlas-colors.mjs.\n// Literal assignments shared by borders, checked fills and thumbnails.\n';
output += `export const atlasColors = ${JSON.stringify(palette)};\n\n`;
const variables = new Map();
for (const [namespace, graph] of graphs) {
  const variable = namespace.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()) + 'Colors';
  variables.set(namespace, variable);
  const colors = fourColor(graph);
  output += `const ${variable} = ${JSON.stringify(colors, null, 2)};\n\n`;
  console.log(`${namespace}: ${graph.size} regions, ${[...graph.values()].reduce((n, s) => n + s.size, 0) / 2} shared borders, ${new Set(Object.values(colors)).size} colors`);
}
output += `export const atlasColorTables = {\n${[...namespaces].map(([id, namespace]) => `  '${id}': ${variables.get(namespace)},`).join('\n')}\n};\n`;
await writeFile(new URL('atlas-colors.js', root), output);
