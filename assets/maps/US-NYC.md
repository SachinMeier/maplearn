# U.S. states and NYC neighborhood maps

The four options are registered in `us-nyc-maps.js`, imported by the shared `maps.js` registry. This keeps the additions separate from continent and water options. Each uses the existing game, score handling, zoom, reveal, bounded panning, and pointer hit testing. No microstate prompt is shown for these maps.

| Asset | Playable regions | Muted context regions |
| --- | ---: | ---: |
| `us-states.svg` | 50 | 0 |
| `nyc-manhattan.svg` | 68 | 6 |
| `nyc-brooklyn.svg` | 68 | 4 |
| `nyc-queens.svg` | 97 | 6 |

Each map has a `.countries.json` roster (the existing game's schema), `.manifest.json` provenance/geometry file, and `.thumbnail.svg` preview. Generated SVGs are self-contained and retain usable colors when opened directly. The game fetches only the selected SVG and roster; thumbnails use reduced detail.

## U.S. source and projection

[U.S. Census Bureau, 2024 generalized states at 1:500,000](https://tigerweb.geo.census.gov/arcgis/rest/services/Generalized_ACS2024/State_County/MapServer/7). This is public-domain U.S. federal geographic data. The exact GeoJSON query is in the manifest, archived as `sources/us-states-census-2024.geojson.gz`.

SHA-256 of uncompressed GeoJSON: `3c426c67e70afe5b79aa9896bfae96f94027565dd5728c6c54f30f55f5dc19db`.

All 50 states are included. Washington, D.C. and territories are excluded. The contiguous states use spherical Albers equal-area with central meridian −96° and standard parallels 29.5°/45.5°. Alaska uses −154°, 55°/65°; Hawaii uses −157°, 8°/18°. Alaska and Hawaii are positioned below the contiguous states at independent scales. Longitudes are normalized around each projection's central meridian to retain the Aleutian Islands across the antimeridian. All source islands, including the Northwestern Hawaiian Islands, are retained. Reveal focuses the largest land polygon; users can zoom into the inset.

## NYC source, conventions, and license

[Chris Whong / NYC Neighborhood Boundaries contributors](https://github.com/chriswhong/nyc-neighborhood-boundaries/tree/a14c924b16ce659d034ab15a8f45229b05a1f1f5), derived from Zillow's 2017 neighborhood boundaries. Source commit: `a14c924b16ce659d034ab15a8f45229b05a1f1f5`. The exact combined distribution is archived in `sources/nyc-colloquial-neighborhoods.geojson.gz`.

SHA-256 of uncompressed GeoJSON: `c79fc3f434c229b0b57de1554f4220ec27bc1e4db04e4de2518ae7a2ce2877b0`.

The user selected smaller colloquial neighborhoods. These maps do **not** use Neighborhood Tabulation Areas. The source has both neighborhoods and overlapping sub-neighborhoods. We merge duplicate slugs (two Warnerville records), then allocate sub-neighborhoods before parents, from smaller to larger area with a stable slug tie-break. Already allocated areas are removed from subsequent shapes, so Alphabet City and East Village, for example, remain separate clickable answers. Parent names apply to their remaining areas. Park context starts green; other nonresidential context remains gray. Neighborhoods with “Park” in their names remain normal quiz targets. All distinct source neighborhood names in the three boroughs are included except the explicit nonresidential context list and these omissions. In Manhattan: Astor Row Houses, Striver’s Row, Tudor City, and Little Australia. In Brooklyn: Southside, Fulton Ferry, Bridge Plaza, Pacific Park, City Line, New Lots, Remsen Village, and White Sands. These sub-neighborhoods are excluded before partitioning; their areas stay with the surrounding neighborhoods, preserving continuous coverage. Sea Gate has no surrounding parent in the source, so its area is merged into adjacent Coney Island. The source's Roosevelt Island emoji is removed and Alphabet City's capitalization is normalized. Marble Hill remains part of Manhattan.

These are approximate, nonofficial interpretations. Nested neighborhood names cannot all retain their entire overlapping extents in a single-choice quiz. This partition convention is described in the map's accessible description and the linked in-game source note. Some source boundaries and coastlines are coarser than city survey data; no block-level survey accuracy is claimed.

**The NYC SVG maps, thumbnails, rosters, and geometry manifests are adaptations licensed CC BY-SA 4.0.** Credit: Chris Whong / NYC Neighborhood Boundaries contributors, derived from Zillow. [License](https://creativecommons.org/licenses/by-sa/4.0/); [archived source notice](sources/nyc-colloquial-LICENSE.md). Changes: borough extraction, duplicate merging, overlap partition, nonresidential classification, shared-edge alignment, local equirectangular projection at 40.73° N, coordinate rounding, SVG/thumbnail conversion. These notices are also embedded in each SVG and linked from each neighborhood game's menu. This asset license does not relicense unrelated application code or Census/world assets.

## NYC subway overlay

The three NYC maps draw the subway as a minor reference layer above the neighborhoods: thin lines in the official MTA trunk colors. Stations are not marked. The source is the MTA's [Subway Service Lines](https://data.ny.gov/d/s692-irgq) on data.ny.gov, archived as `sources/mta-subway-service-lines.geojson.gz`; its URL and checksum are in the matching `.source.json` file and in each manifest's `subway` entry.

- Lines use the same projection as the neighborhoods. They are simplified to .05 SVG unit (about 1 m) and clipped to the borough's coastline, so tunnels and bridges end at the shore. The Staten Island Railway is excluded.
- Where trunks share track (for example Queens Blvd or Culver), one color is visible. The draw order is in `subwayGroups`, with shuttles last.
- Line strokes do not scale with zoom. The whole layer is `aria-hidden` and `pointer-events="none"`, so it never affects hit testing.

## Geometry construction and verification

All maps use polygon fills without strokes and one shared black border mesh derived from the same TopoJSON topology. Hover and solved colors therefore cannot double a border. Coordinates are rounded to three SVG decimal places. No line simplification is applied to the playable SVGs; preview thumbnails alone are reduced.

NYC boolean subtraction creates tiny numerical slivers. The generator snaps points within .015 SVG unit, inserts near-collinear junctions within .002 SVG unit, removes zero-width spikes and residual rings below .05 square SVG unit, unions each cleaned feature, and repeats noding. This is a subpixel topology cleanup, not an accuracy claim about colloquial boundaries. The SVG tests audit the actual output: every nonzero fill segment has one or two owners and exactly one matching border stroke. Browser tests check the interior anchor of every target against native hit testing, plus desktop clicks, mobile taps, scores, reveal, retry, and switching maps.

Reproduce offline from the project root:

```sh
npm run maps:us-nyc
node --test tests/us-nyc.test.js
npx playwright test tests/us-nyc.spec.js --workers=2
```

The generator checks the archived sources' checksums and needs no network. It changes only these four maps and their derived assets. Use the normal `npm run dev` server for local previews.

## U.S. river references

The states map includes 33 river main stems as non-interactive geographic context, in the existing Albers projection and Alaska inset. State geometry and the 50-answer roster are unchanged. The menu thumbnails include the same river network.

`scripts/us-state-rivers.mjs` assembles main stems from the pinned [Natural Earth 1:10m rivers and lake centerlines](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-rivers-lake-centerlines/) archive, plus an archived Atchafalaya subset of its North America supplement. Both are public domain. Away from borders, reservoir centerlines are retained. On 16 rivers, the generator follows the same Census vertices as the state outlines between geographic anchors. This cartographic choice includes historical bends where the modern channel has moved. The thumbnails preserve these vertices too. A graph connects source endpoint mismatches of at most 0.04 degrees and selects a continuous route between explicit upstream/downstream anchors. Larger gaps fail generation. The Columbia includes its short confluence reach stored under Snake river ID 103 in Natural Earth; the full Snake remains a separate tributary.

Wide tidal river sections and bays come from public-domain [Census TIGERweb areal hydrography](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Hydro/MapServer/1), archived in `sources/tiger-us-river-outlets.geojson.gz`. Its adjacent `.source.json` records selection bounds, exact supplemental queries, retrieval dates, and checksum. This includes small connecting channels and lake-classified delta water, avoiding gaps between the Atchafalaya/San Joaquin and their coastal bays. Polygon holes are retained, and internal source seams have no stroke.

The [USGS description of the Old River junction](https://pubs.usgs.gov/wri/wri97-4223/pdf/wri97-4223.pdf#page=24) places the head of the Atchafalaya where the Old River Outflow Channel meets the Red. The map shows the channel separately from the Mississippi to that junction. Generalized centerlines around the junction were traced using the banks in `sources/tiger-us-rivers.geojson.gz`.

Each main stem is one open SVG subpath. Tributaries meet a vertex inserted into the receiving river; coastal outlets meet the state coastline or a connected tidal-water polygon. Source-to-map outlet adjustments are limited to two SVG units. No river is clipped against individual state polygons. The Columbia and Yukon start at their Canadian-border crossings. The Colorado ends at its downstream U.S.–Mexico crossing, with a continuation arrow: its Mexican course is outside this states map. The layer depicts geographic courses, not current discharge or guaranteed perennial flow.

Regenerate offline with `npm run maps:us-nyc` and `node scripts/generate-royal-thumbnails.mjs`. `tests/us-state-rivers.test.js` checks source checksums, single-path continuity, exact tributary junctions, drainage without cycles, and a connected tidal polygon reaching the visible coastline for every estuarine outlet. `tests/us-nyc.spec.js` checks that rivers remain visible on zoom without intercepting state clicks on desktop and mobile.

### San Francisco Bay inlets

The Sacramento and San Joaquin share a single unioned bay polygon through the delta, Suisun Bay, Carquinez Strait, San Pablo Strait, and the Golden Gate to an explicit Pacific Ocean point. `sources/tiger-sf-bay-inlets.geojson.gz` supplements the regional water with native-resolution Census vertices at the three narrow inlet areas, including unnamed and ocean-classified water at the Golden Gate. The adjacent source manifest records the exact queries and clipping rectangles; `node scripts/fetch-sf-bay-inlets.mjs` is an optional network refresh, not part of offline map generation.

The union is built before projection and coordinate rounding so source tile seams do not divide the inlet. A 1.3-screen-pixel stroke in the same color as the ocean keeps narrow channels legible when zoomed out; it does not add artificial centerlines across bays. The actual shoreline and island holes remain in the underlying polygon. Regression checks require both river outlets and each named passage to lie in the same connected water component, with the Pacific point outside California land. Browser tests additionally flood-fill rendered water pixels at overview and detail scales on desktop and mobile, rather than accepting contact with any shoreline as proof of an ocean outlet.


### Georgia border rivers

The Chattahoochee follows Georgia’s Alabama border and connects to the Apalachicola at Lake Seminole, preserving its downstream route to the Gulf. Natural Earth stores both under river ID 250; the overlay gives the downstream Apalachicola its own name. Along the South Carolina border, the Savannah is joined by its upstream Tugaloo and Chattooga courses, including reservoir centerlines. All three junctions are checked for continuity, and the two systems terminate at their coastal outlets. No additional source download is needed.
