# Maps

The Royal Atlas styling, animation, asset-generation and local preview instructions are in [ROYAL-PREVIEW.md](ROYAL-PREVIEW.md).

A static geography game. No runtime dependencies or backend. The optional build
checks JavaScript syntax and copies the static site into `dist/` for deployment.

## Run

```sh
npm run dev
```

Open http://127.0.0.1:4173. Serve the project directory; ES modules and data fetches require HTTP rather than opening `index.html` as a file. All asset URLs are relative, including under a repository subpath. Navigation uses hashes.

## Social previews and icons

The homepage includes Open Graph and Twitter large-image metadata pointing to
`assets/social/world.png` (1200 × 630). The stylized world artwork reuses the
playable map's Miller projection and shared country borders, centered on a blue
radial gradient without surrounding text or decoration. The same PNG is used
by `../pirategames/images/games/maplearn.png`; copy it there after regeneration.
Metadata uses the
canonical domain in `CNAME`, `https://maps.pirategames.org/`; update the URLs in
`index.html` if the public domain changes.

Maps currently use hash links such as `#/europe`, not separate HTML paths.
These links share the homepage's world preview. Map-specific previews would
require separately served pages with static metadata and PNG versions of each
map's existing thumbnail; changing metadata in JavaScript alone is insufficient.

The existing globe SVG also supplies ICO, PNG, Apple touch, and web-manifest
icons. Browser-based artwork/icon regeneration is disabled after removing
Playwright; the generator source and checked-in artwork are retained.
The ordinary build copies the generated assets without launching a browser.
Icons and the web manifest are included in the offline interface cache.

## Before and after screenshots for pull requests

The UI screenshots workflow runs on pull requests that change the pages, styles, scripts, assets or data of the site. It builds the merge base and the head revision. `scripts/ui-screenshots.mjs` then plays the same steps in each build and captures two groups of states:

- **Fixed states:** 30 states of the home page, the setup dialogs, a World round, a Cities round and the flashcards. Some have a second capture at a phone size. A dialog state captures the dialog only. The home states capture the full page. Other states capture the viewport (1280 × 800, or 390 × 844 for a phone).
- **Map states:** for each map whose files differ between the two builds, the start of a round (`map-ID`) and the map with all regions revealed (`map-ID-revealed`). Cities gets one state for each of World and US. A new map shows only "after". A removed map shows only "before". The script finds these maps from the file hashes in `dist/offline-catalog.json`.

The script compares each state between the two builds and keeps a state only when its pixels differ. To make equal code give equal pixels:

- The browser clock is frozen and reduced motion is on, so the home scene and the map do not animate.
- `Math.random` gives each script file a fixed sequence, so the order of regions and cards is the same.
- The service worker is blocked.
- Chromium does not always draw the edge of a rounded or rotated element the same way. Two images are equal when at most 40 pixels differ by more than 8 of 255 levels.

The workflow posts one comment on the PR with a `State | Before | After` table of the changed states. A later run replaces the comment. A PR with no changed state gets no comment. A dash in one column means that the steps could not reach the state at that revision. The run log gives the reason.

- **New or changed screens:** add or update the steps in `scripts/ui-screenshots.mjs` in the same PR. Add each new state to `STATES`. A new map needs no step.
- **Image storage:** one commit per PR at `refs/ui-screenshots/pr-NUMBER` in this repository. The ref is not a branch, so it does not appear in the branch list. Each run replaces it. To remove it, run `git push origin --delete refs/ui-screenshots/pr-NUMBER`.
- **Permissions:** the job that builds and runs the site has read-only access. A second job, which runs no PR code, has `contents: write` and `pull-requests: write` to store the images and write the comment.
- **Forks:** a PR from a fork gets no comment. Download the ZIP from the run page instead. The artifact is kept for 14 days.
- **Map details:** the Map screenshots workflow is separate. It renders each changed map SVG without the site's scripts, with close views of some river areas, and uploads an artifact.

To request screenshots for an existing PR, push a trusted revision that contains the workflow to a branch named `screenshots/pr-NUMBER`. For example, run `git push origin master:refs/heads/screenshots/pr-3` for PR #3. Delete the branch afterwards.

To compare two checkouts locally, run `npm run build` in each, then run the following. The script needs port 41731, or the port in `SCREENSHOT_PORT`. Install the browser with `npx playwright install chromium` if required.

```sh
node scripts/ui-screenshots.mjs BEFORE_DIR AFTER_DIR test-results/ui-screenshots
```

- `SCREENSHOT_MAPS=all` captures every map. `SCREENSHOT_MAPS=europe,cities` captures the named maps.
- `SCREENSHOT_FLOWS=game,cities` runs only the named flows of the script.

## Cities

**Cities** (under Other) is played differently from the region maps. Choose
**World** or **US**, then **2 min**, **5 min** or **Unlimited**. Tap the map where
a city is and type its name. A guess within 100 miles counts: the real location
(green) and your pin (red) stay on the map, joined by a dashed line. Farther
guesses show the distance and fade away. Each city gets one guess per round:
found or missed, it cannot be guessed again. Unknown names and repeats keep the
pin so the name can be corrected. The last 30 seconds of a timed round show in
red. **End game** in the menu finishes early, and **Retry** starts a new round
after completion. After a round, click **Complete** to reopen your scores, with
**Home** and **Retry** available. On desktop the pointer is a pushpin that
presses into the map.

The results show a score, cities found, guesses, and two average distances
(found cities, and all scored guesses). The score is (found − failed guesses) ×
((100 − average found distance) ÷ 25): failed guesses cancel finds, and
precision scales the result slightly (×4 for pinpoint finds, ×0 at 100 miles).
With nothing found the score is 0. Direct links use
`#/cities?scope=world|us&time=2|5|unlimited`. Rounds are not saved between visits.

**World** has 15,000 cities outside the United States and Puerto Rico (shown
muted): every sovereign capital plus the most populous other cities, from
GeoNames (CC BY 4.0). **US** has every GeoNames place over
15,000 people in the 50 states, Washington DC and Puerto Rico (about 3,100), on
an Albers map with Alaska, Hawaii and Puerto Rico insets. Names match regardless
of case, accents, punctuation and spacing, and include common alternates
(Bombay, Peking, Kiev); when a name repeats, the namesake nearest the pin counts.

The World map reuses the World map's land and coastlines, with faint borders and
Natural Earth's major rivers (scale rank ≤ 5) and lakes (≤ 4). The US map is
built from detailed U.S. Census TIGER state boundaries minus TIGER water (every
bay, sound and ocean polygon, lakes and reservoirs over 20 km², and connected
wide reaches of selected rivers over 0.5 km²), simplified to about 50 m
(Alaska about 200 m). So Manhattan is an
island and the Hudson, Delaware, Potomac and the Sacramento–San Joaquin Delta
are open water to the sea. Sea coasts are dark; lake and river shores are light.
River lines use complete named Natural Earth courses listed in
`scripts/us-city-rivers.mjs`, including lake centerlines and named headwaters.
Small digitization gaps are snapped closed. Wide-river polygons are retained
only when they intersect a selected course; disconnected snippets are removed.
Lines are clipped only at international borders, with border rivers retained
whole to avoid gaps from differently generalized boundary bends. Each layer is split
into tiles so the maps pan smoothly. Regenerate offline with
`npm run maps:cities` after `npm run maps:generate`; pinned snapshots and
checksums are in `assets/maps/sources/geonames-cities.source.json`,
`tiger-us.source.json` and `tiger-nyc-harbor-water.source.json`.

On every map, holding **W A S D** pans smoothly until released.

## Offline map downloads

Each map card has a **Download** button and its approximate uncompressed size.
Wait for the green **Saved** check, then reopen the same address in the same browser
without a connection. Downloads include that map's SVG, roster, and label data;
the shared interface and thumbnails are saved automatically. **Remove** deletes
only that map's offline copy. Playing a map does not automatically save it.

Downloads have no scheduled expiry. Browser site-data clearing, private browsing,
or storage eviction can remove them; the app requests persistent storage when a
map is downloaded, but browsers may decline it. HTTPS or localhost is required.
External links and the temporary title demo are not included in offline saving.

The build generates `offline-manifest.js` and `offline-catalog.json` from the
current assets. Each map version is a deterministic SHA-256 hash of its three
file paths and contents; individual file hashes validate downloads. Unchanged
files produce unchanged versions. `npm run dev` generates these catalogs before
starting the server; restart it after editing assets.

The app checks the small server catalog on opening, returning to the home menu,
regaining focus, or reconnecting (at most once a minute). A saved map whose
version differs shows **Refresh** with a two-arrow icon. Refresh downloads and
validates a separate complete bundle before switching to it. Failed or mixed
release downloads keep the old saved map playable. Refreshing also clears the
in-memory map data so the next game uses the new version, without reloading.
**Remove** appears on card hover or keyboard focus, and stays visible on touch.

Interface updates still activate after all Maps tabs close. They preserve saved
maps and do not automatically download map updates. Offline catalog checks fail
quietly; downloads have no scheduled expiry. The retained, currently disabled
`tests/offline.spec.js` covers offline play, explicit refresh, content validation,
failed-refresh recovery, and removal.

## World map

The game loads `assets/maps/world.svg`, a detailed rectangular Miller cylindrical map generated once from Natural Earth's public-domain 1:10 million map units. All 250 playable codes have actual geographic polygons. The SVG retains the source detail without simplification, uses a single shared border mesh, and supplies padded dashed hit outlines for 89 small countries and territories. It is about 18.0 MB uncompressed (6.2 MB with gzip).

The map wraps horizontally: pan east from Kamchatka into Alaska and keep going. The asset is fetched once. `wrapped-map.js` adds two reusable neighboring sets of SVG `<use>` references, sharing the central source geometry and country state. The camera recycles its horizontal position, so panning never appends more maps or accumulates coordinates. At most three world positions exist; offscreen neighbors are hidden. The zoom-out limit exposes at most 1.8 world widths, including on ultrawide displays.

`data/countries.json` is a snapshot of the code, name, and microstate fields from the sibling `gquiz/data/countries.json`. Its 250 entries include 48 flagged microstates/territories. The flags are preserved verbatim; Vatican City, Monaco, Singapore, and Andorra remain included when filtering. This is a local copy so the projects can be served independently.

See [the map asset notes](assets/maps/README.md) for source provenance, country-code mappings, geographic limitations, and the offline regeneration procedure.

## Continent maps

The home menu also offers North America, South America, Europe, Africa, Asia, and Oceania, each with a geographic thumbnail and the same microstate choice, guessing, reveal, scoring, and retry behavior. Direct links use `#/north-america`, `#/south-america`, `#/europe`, `#/africa`, `#/asia`, and `#/oceania` (optionally followed by `?microstates=0` or `1`). Only the selected map's SVG and roster are loaded; each is cached for subsequent rounds.

Regional assets reuse the world SVG's detailed polygons, small-country hit outlines, and shared border mesh. They do not wrap. Panning stops at their rectangular frame in both directions; an axis stays centered while its entire frame fits onscreen. Asia and Oceania join geometry across the date line into a single continuous view, and North America retains the western Aleutians.

Europe shows Russia west of an approximate Ural-range crop. Asia includes all Russia, including Kaliningrad and the easternmost islands. Oceania includes Indonesia and Timor-Leste, Australia, New Zealand, and the Pacific countries and territories through French Polynesia and all Pitcairn island components. It excludes Hawaii, Taiwan, Christmas Island, Cocos (Keeling), and Antarctic/Indian Ocean territories. Only the Pacific components of the U.S. Minor Outlying Islands appear. Hawaii remains part of the U.S. on North America and World.

The regional lists are stored explicitly in `data/regions.json`. They start from GeoLearn's continent assignments, with Russia also in Asia, Indonesia and Timor-Leste also in Oceania, and South Georgia and the South Sandwich Islands assigned to South America. Cyprus follows GeoLearn's Europe assignment, while Turkey and the Caucasus countries follow its Asia assignment. Country names and microstate flags always come from the existing world roster. Non-roster countries are omitted from each regional map.

Run `npm run maps:regions` to regenerate all six regions, in menu order, from the existing world SVG. `npm run maps:generate` rebuilds the world first, then the six regions. Each region has an SVG, a playable roster, a manifest with source checksum and reveal anchors, and a lightweight thumbnail. Playable geometry is never simplified; only thumbnails are reduced.

Run `npm run maps:thumbnails` to refresh just the six continent previews and the oceans preview. Continent previews include the shared country-border mesh; ocean coastlines use distance-based simplification to retain corners and avoid diagonal shortcuts. These previews are also refreshed by their respective map generators.

## European rivers

**European Rivers** appears in **Other** at `#/europe-rivers`. It has 31
selectable blue river paths over a muted national-border map, from Ireland to
western Russia, excluding Iceland. The Volga target covers its upper course
within this frame. This is a geographically balanced selection of major rivers,
not a ranking by length. Solved rivers become thicker and dark blue.

The invisible tap corridor follows each river and stays 13 screen pixels wide
as the map zooms. Countries and borders do not accept guesses. The existing
reveal, reveal-all, score, retry, keyboard, pinch, and pan controls apply.
Run `npm run maps:rivers` to rebuild from the archived Natural Earth snapshots.
See [the river map notes](assets/maps/EUROPE-RIVERS.md) for the roster and sources.

## French departments

The home menu offers **French Departments** at `#/french-departments`: 101
departments, including five overseas departments in unlabeled insets around
metropolitan France. Corsica remains in geographic position. It uses the same
zoom, guessing, reveal, scoring, and retry controls, without a microstate prompt.
Generate its local assets with `npm run maps:france`; see
[the French map notes](assets/maps/FRANCE.md) for source attribution, projection,
license, and verification details.

## Indian states

The home menu offers **Indian States** at `#/indian-states`:
28 states and 8 union territories, including Telangana, separate Jammu and
Kashmir and Ladakh, and the merged Dadra and Nagar Haveli and Daman and Diu.
It uses the existing zoom, pan, guessing, reveal, scoring, and retry controls.
Seven small regions have dashed click circles. The islands remain in their
geographic positions, and no microstate prompt is shown.

Generate its local assets with `npm run maps:india`; see
[the Indian map notes](assets/maps/INDIA.md) for provenance, licensing, and tests.

## Chinese provinces

**Chinese Provinces** appears in **Other** at `#/chinese-provinces`. It includes
33 province-level divisions: 22 provinces, five autonomous regions, four
municipalities, Hong Kong, and Macao. Taiwan is absent from both the geometry
and the quiz roster. Small divisions have nonoverlapping dashed click circles.
The existing guessing, reveal, titles, zoom, pan, scoring, and retry controls apply.

Regenerate offline with `npm run maps:china`. See [the Chinese map notes](assets/maps/CHINA.md)
for source provenance, the full roster, and verification details.

## Completed-region titles

Area maps use the fitted title strategy from the France experiment. Correct
answers and individual reveals add names to checked regions;
unchecked regions have no visible titles or hover-name callouts. Retry and map
switching clear the titles. Massachusetts towns keep their existing point labels.

`region-titles.js` shares the placement engine with the demo. Each name is laid
out once when checked, with fixed position and wrapping, continuous sizing while
zooming, and a smooth fade for small text. Tiny regions and targets without an
area use one connected pill on hover, focus, or tapping a checked target. Tapping
a checked region inspects its name without recording a wrong guess. Readable
inline titles never get a duplicate pill. Labels do not intercept map clicks.
Wrapped world copies reference the same live title layer, and filtered regions
never receive titles. Water-map names use white text against completed blue water.

The retained, currently disabled `tests/region-titles.spec.js` covers completion
visibility, native text containment at overview and zoom, stable nodes/wrapping,
small-name interaction, filtering, and retry across every map.

## Temporary title experiment

Open `title-demo/` from the home page to test settings with every department
name available immediately. All 101 names receive an interior position and fixed line wrapping
once at load time, shrinking each initial layout until its full rectangle fits
inside its department. Zoom, pan, resize, and text-size changes retain those
positions, line breaks, and DOM nodes.

Camera updates apply continuous SVG scaling around each title's fixed center.
A smooth saturation curve approaches an 18-screen-pixel font size without
rounded font steps, delayed layout rebuilds, or abrupt wrapping changes.
Names fade in between 3 and 6 screen pixels in the default **Zoom or hover**
mode. **All fitting titles** bypasses that fade, and **Show titles** controls
both the map titles and the temporary callout.

Hovering a hidden or faint name shows one readable pill with a connector to
its department's interior anchor; tapping/selecting supports the same behavior
without a mouse. Its inline name is suppressed while that pill is shown. The
pill disappears when the inline name becomes fully readable, and visible
names never receive a duplicate. Callout placement stays within the map viewport
and favors positions that cover less existing text. The ordinary map titles
remain plain text with no borders or outlines. **Fit map** restores the overview.

The demo controls live in `title-demo/index.html`, `title-demo.css`, and
`title-demo.js`, with tests in `tests/title-demo.spec.js`. Gameplay and the demo
share `region-titles.js` and `title-placement.js`; retain those shared modules
when removing the demo and its `title-demo-link` home card.

## Massachusetts towns

**Massachusetts Towns** is in the U.S. menu at `#/massachusetts-towns`.
Its 64 town and city targets include Milton, Braintree, Norfolk, Wellesley,
Lexington, Concord (Massachusetts), and Hull. Dashed circles surround town hall
locations from [MassGIS](https://www.mass.gov/info-details/massgis-data-town-and-city-halls)
over the existing Census state geometry, including Cape Cod, Martha's Vineyard,
Nantucket, and surrounding states. These circles are enlarged click targets,
not municipal boundaries. Every circle has a radius of 12 map units, so nearby
town targets can overlap. In an overlap, the circle drawn on top receives the tap;
the exposed portion of either circle remains clickable.
Zooming in does not enlarge towns: each whole town (circle and dot, with its
label's anchor) keeps its overview screen size, so it shrinks relative to the
map. On narrow screens, where overview circles are tiny, they first grow to a
14 px tap radius (`townScale` in `town-labels.js`). Target circles on every map
are see-through (22% fill, 45% when solved), so borders, coastlines and rivers
show beneath them.
Names stay hidden until a correct guess or reveal checks off the town. Checked
towns turn green and show their names near their circles, with placement
chosen to avoid other labels and circles. Curated placements in `maps.js`
reserve space first: Brockton, Bridgewater, Lexington, Tewksbury, Reading, and Newburyport
below; Salisbury and Cambridge above; Chicopee and North Adams right; Northampton left; Springfield below-right;
Agawam below-left. These adjacent labels do not need connectors.
Longer names wrap; crowded labels have
a short leader. Labels remain attached while panning and zooming, cap smoothly
at 16 screen pixels, and never intercept clicks. Retry clears them.
Automatic town reveals ease in and out over 1.1 seconds and stop at 3× the
overview zoom, preserving surrounding geography. The revealed name remains
until the movement finishes, with a short pause before the next prompt.
Manual zoom remains unrestricted by this automatic framing cap. Map-specific
`focus` settings in `maps.js` override the shared viewport defaults; other maps
retain their existing reveal behavior. Reduced-motion preferences skip animation.

Reference rivers (Charles, Neponset, Connecticut, Housatonic, Merrimack) are
USGS NHD main-stem centerlines, archived in
`assets/maps/sources/nhd-massachusetts-river-flowlines.*`. Each is one continuous
line, including through wide water, and continues into neighboring states. The
Census coastline is generalized and fills small harbors, so a river mouth that
falls inland (the Charles, in Boston's inner harbor) is extended to the nearest
coastline point. The manifest's `riverMouths` records each extension.

MBTA transit is drawn as a thin reference layer over the town circles. It shows
the subway (Red Line with the Mattapan trolley, Orange, Blue, and Green lines)
and the commuter rail in purple, all in official MBTA colors, with small nodes
at subway stops and commuter rail stations. The Silver Line (bus rapid transit)
and seasonal or special-event rail (CapeFLYER, Foxboro) are omitted. Sources are
MassGIS's MBTA Rapid Transit and MBTA Commuter Rail layers, archived in
`assets/maps/sources/mbta-*`. Lines and nodes keep a constant screen size at
every zoom. Station nodes stay hidden until the camera is zoomed in to 4 CSS
px per map unit (about 17 px per km, the SVG's `data-detail-scale`), when
`viewport.js` adds a `show-detail` class and they fade in. The layer never takes clicks, so taps on a line or node reach the
town underneath. The NYC maps use the same line style (`scripts/transit.mjs`)
without station nodes.

The roster is curated in `data/massachusetts-towns.json`. Barnstable's town hall
is in Hyannis; Salisbury represents the municipality containing Salisbury Beach.
Island municipalities Tisbury and Edgartown represent locations on Martha's
Vineyard, rather than treating the entire island as a town.
The archived MassGIS snapshot and Census source checksums are recorded in
`assets/maps/massachusetts-towns.manifest.json`. Regenerate entirely offline
with `npm run maps:massachusetts`. No additional runtime services are needed.

## Map asset contract

1. Add a trusted local SVG and its country roster, then register their relative paths in `maps.js`.
2. Give the root a `viewBox` covering the entire map. Omit `data-placeholder="true"` to remove the placeholder note.
3. Wrap each country's geometry in `<g data-country="XX">`, using the uppercase codes in the country data. Keep coordinates in the root SVG coordinate system (bake transforms into paths). Each playable code must have geometry; missing countries produce an error instead of an unwinnable game.
4. Give filled geometry the `region-fill` class. For shared borders, use a separate, noninteractive border mesh (`pointer-events="none"`) and override region strokes so borders are drawn once. Group islands with the main region. Set `data-border-owners="XX YY"` on each mesh path so filtering can remove coastlines belonging only to hidden regions. A `context-` owner identifies noninteractive land.
5. Put optional padded fill paths with class `hit-area` inside the matching country group, plus noninteractive dashed `hit-outline` paths for their outlines. The native SVG hit test and common camera keep these aligned at every zoom. Avoid overlapping hit areas; their document order determines which receives a tap.
6. Do not add visible country labels to the real map. Accessible names and keyboard controls are supplied from the manifest.
7. Set `data-focus-box="x y width height"` on country groups to frame their main landmass or small-region hit outline during reveals. Without this, the camera uses the entire group's bounding box, which may span the world for island groups and countries crossing the antimeridian.
8. For a rectangular repeatable map, set `data-wrap-width` to the exact tile width. Match land on the left/right edges, omit artificial seam strokes, and keep padding inside the tile by transferring overflow to the opposite side. Use self-contained geometry CSS selectors such as `.map-region` so styles also apply in `<use>` instances.

The original tile fixture remains available through `npm run placeholder`; the game no longer loads it. Regenerate the real asset offline with `npm ci && npm run maps:generate`. These packages are development tools only; gameplay has no runtime dependencies or build requirement.

## Controls and scores

- Tap/click a region to guess. Each incorrect region tap counts as a mistake, including a previously completed region. Ocean/background clicks are ignored.
- Click the country pill or choose **Reveal** in the menu to fill and center the current country. Reveals count separately from correct guesses.
- Drag to pan; pinch or wheel to zoom. World wraps continuously east/west; continent maps stop at their frame. **Reset Zoom** in the menu restores the starting view. Drags, pinches, and canceled touches do not submit guesses. World reveals and keyboard focus move to the nearest repeated position.
- Keyboard: WASD to pan (works without focusing the map), or arrow keys while the map has focus. Tab to regions, Enter/Space to guess, +/− to zoom, 0 to fit. Focusing a region brings it into view. Dialogs contain focus; Escape closes setup and menu. WASD shortcuts pause while typing or using a dialog.
- Retry on the completion screen starts a fresh shuffled game with the same filter. Progress saves automatically in browser local storage after every guess or reveal. Reloading, or switching directly to another map and back, restores its country order, next target, solved/revealed regions and labels, and all three score counts. Each map and microstate option keeps a separate round. Going Home discards the current map's round, and a completed round is not kept: reopening that map starts fresh. Saves stay in this browser and are lost if site data is cleared. If storage is unavailable or a save no longer matches the playable roster, the game starts a fresh round. The filter preference also persists when browser storage is available.

## Verify

```sh
npm ci
npm test
npm run build
```

Playwright was removed on 2026-11-02. Browser specs and configuration remain as
source for future migration, but browser tests and browser-based social-asset
generation are disabled. `npm test` runs only the Node unit and asset tests.
The following browser coverage describes the retained suite, not current CI.

Tests cover scoring, canonical filtering, completion, retry, load recovery, zoom/pan hit testing, resize, and mobile touch gestures. Asset tests check roster coverage, the source checksum, nonoverlapping hit outlines, matching date-line cuts, and every individual boundary segment: one border stroke with coordinates exactly matching adjacent fills, with no artificial seam strokes. Wrapping tests cover native clicks on repeated Alaska, synchronized solved state, continuous seam drags, nearest-copy reveals, ultrawide resizing, and fixed instance/download counts after hundreds of pan steps in both directions. Browser tests use shortened country responses for completion and selected wrapping scenarios; production has no test bypass.

To preview the build manually, run `npm run build && npm run preview` on port
4174. The development server can keep running on port 4173.

Regional tests additionally cover every roster and native country hit target on desktop and mobile, Pacific island retention, all-Russia coverage, unique shared borders, finite pan limits, immediate reversal at an edge, resize/reset, completion, and switching between maps.

## GitHub Pages

`.github/workflows/ci-pages.yml` runs Node unit/asset tests and builds the static
site on pushes. The existing default-branch deployment uses that build. Browser
smoke checks are disabled. **Unit and asset tests (manual)** runs the same checks
without deploying. Map assets are already generated; the build excludes source
datasets and includes the standalone title-demo page.

One-time setup after pushing this project to a GitHub repository:

1. In **Settings → Pages**, set **Source** to **GitHub Actions**.
2. Set **Custom domain** to `maps.pirategames.org`.
3. At your DNS provider, set the `maps` CNAME record to `<owner>.github.io`
   (the GitHub user or organization that owns the repository; no repository path).
4. Enable **Enforce HTTPS** once GitHub has provisioned the certificate.
5. Push to the default branch to run **Test and deploy Pages**.

The repository's `CNAME` is copied into the build to record the intended domain.
GitHub Actions deployments require the domain setting above even with that file;
see [GitHub's custom-domain documentation](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).

### Before and after screenshots for map pull requests

The Map screenshots workflow compares the base and head SVGs for each changed map in `assets/maps`. It skips thumbnails. The U.S. States comparison includes close-ups of the Mississippi, Old River junction and Chattahoochee. Open the workflow run summary to download the ZIP. The `before` and `after` folders use matching filenames. Added and removed maps appear on one side only.

To request screenshots for an existing map PR, push a trusted revision containing the workflow to a branch named `screenshots/pr-NUMBER`. For example, run `git push origin HEAD:refs/heads/screenshots/pr-15` for PR #15. The workflow reads the PR's current revisions. The workflow needs no App key and has read-only repository access.

Signed-in users with repository read access can download the artifact for 14 days. To share it in a PR, copy the download link from the run summary into the PR description. Check the head commit before sharing. GitHub App installation tokens cannot upload native PR attachments.

## Flashcards

Open `/flashcards/` or select Flashcards under Other. Download the deck from
the home page for offline practice. The download includes Outlines, Flags,
and Capitals. The browser stores scores and filters on this site.

The 243 cards and country metadata come from gquiz. The outlines come from
[mapsicon](https://github.com/djaiss/mapsicon), with the Bahamas outline from
Natural Earth 1:10m Admin 0 Countries v5.1.2. The flag PNGs are local copies
of the original [FlagCDN](https://flagcdn.com/) images at 640 pixels wide.
The build reads `flashcards/data/cards.json` to include each image in the
offline download.
