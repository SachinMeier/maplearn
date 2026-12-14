# Royal Atlas

The complete Royal Atlas preview, including the World and U.S. Cities modes used by the design. It runs locally and requires no CDN.

## Preview

```sh
npm ci
npm run build
npm run preview
```

Open http://127.0.0.1:4174/ . Development without a build uses `npm run dev` on port 4173.

- World Cities: http://127.0.0.1:4174/#/cities?scope=world&time=unlimited
- U.S. Cities: http://127.0.0.1:4174/#/cities?scope=us&time=unlimited

## Design

Map pages retain the map, hamburger menu and question pill. Gold frames, a gold name placard, Cormorant Garamond answer labels and antique-gold completed regions provide the atlas treatment. Repeated world instances share their colors, including Antarctica. Touch-screen automatic focus keeps southern-edge targets clear of the bottom placard. The question name stays centered between the placard face and score divider, including wrapped long names.

The catalog centers World between the full-color muses and ship paintings. The muses hold a brown-ink antique map on curled parchment, beside an Atlantic-facing engraved globe. European Rivers has a parchment-colored thumbnail. Playable maps have no decorative ship, eight-point compass, or rhumb lines, including World and both Cities variants (World and US). Cards have one gilded outer frame and a gold name placard without side foliage over the top of each thumbnail. All 19 thumbnails use the existing map geometry, positioned below the titles and extended to the bottom of the frame, without thumbnail compasses. Download controls overlay the map with a transparent footer, outlined gold Download button and 22px embossed gold wax Saved seal. Section headings toggle their cards with click, Enter or Space and show a card count only while collapsed. The GeoLearn armillary has no leaf decoration. The header compass, tilted eight degrees left of north, also supplies every favicon and PWA icon.

Pointer interaction does not leave a gold focus outline or select card/control text. Keyboard navigation retains a visible ivory focus indicator.

## Animation

`royal-motion.js` animates the astrolabe, with a hand mask that keeps the fingers in front of its rings. `ship-motion.js` uses locally vendored Three.js and layered painted assets. The main hull and its contacting water share one stationary foreground layer. Sail meshes billow; foreground waves move away from the hull; clouds drift slowly left; the distant ship travels left and wraps around. The original irregular painting outline is preserved.

Animations pause when hidden, offscreen or in a game. Reduced-motion and mobile layouts retain static artwork, and the original painting is the WebGL fallback. Asset-generation notes live in `assets/royal/*.txt`; the Three.js license is in `assets/vendor/three/`.

## Regeneration and checks

```sh
npx playwright install chromium
npm test
npm run build
npm run test:royal
npm run test:browser -- --workers=2
```

`test:royal` starts its own static server on port 4191 and checks the catalog, offline thumbnails, download hover and saved state, motion lifecycle, fixed hull and hand, focus treatment, placard spacing and repeated-world colors. Screenshots and reports are ignored by Git. Individual root check scripts use `ROYAL_BASE_URL` or default to port 4174. The optional `royal-preview.config.js` targets an already running preview.

`npm run assets:royal` regenerates thumbnails, the orb and favicon formats. Playwright is needed for favicon rasterization. Generated art and original geographic source snapshots are checked in; temporary artwork, `dist`, screenshots and local reports are excluded.

The snapshot also includes Cities data/generation, viewport and hover behavior, and progress handling: unfinished rounds resume on reload, while Home and completed rounds clear their saved progress.
