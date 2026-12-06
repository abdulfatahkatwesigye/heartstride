# Heartstride: A Journey of Us

A romantic game built as a personal gift, combining an original match-3
puzzle game (Love Match) and an original 3D endless runner (Together Run)
into one connected story, wrapped around a wardrobe system, a memories
scrapbook, and a world map that ties both modes together.

Nothing here is copied from any existing game. Nearly everything (every
match-3 piece, every screen, every sound and animation) is generated in
code: SVG, Canvas, and Three.js primitives, with zero external image or
audio dependencies. The one deliberate exception is the two runners and
the ambient people/animals in Together Run, which use real rigged 3D
character models instead of hand-built primitive shapes (see "3D character
models" below for why, and for full credit/license details). The only
network dependency beyond that is the Google Fonts stylesheet in
`index.html`, which is purely cosmetic: if it fails to load (or the device
is offline), the game falls back to system fonts and keeps working
normally.

## 3D character models

The two runners in Together Run, and the ambient people/animals along the
road, use real rigged glTF character models (`assets/models/Xbot.glb` and
`assets/models/Fox.glb`) with real skeletal running/walking animation,
instead of primitive-geometry figures. This was a deliberate switch made
partway through the project: the original brief asked for everything to be
procedurally generated with no external 3D assets, but hand-built
primitive geometry (boxes, capsules, spheres) has a hard visual ceiling -
it reads as blocky shapes no matter how it's animated. Getting an actual
articulated human figure with correct joints and a real running gait
requires an actual modeled-and-rigged asset; there's no way to procedurally
generate that from code.

Both models are free, appropriately licensed assets pulled from the
official Three.js example asset library (MIT licensed, same license as
Three.js itself): `Xbot.glb` is the standard Mixamo/Adobe "X Bot" rigged
mannequin (used here at two different color tints for "him" and "her"),
and `Fox.glb` is the well-known CC0 low-poly fox model bundled with
Three.js's own skinning demos. Neither is a photorealistic human, but both
are real, professionally modeled and rigged 3D characters, not boxes and
spheres - which is the specific thing this switch was meant to fix. If you
want to swap in different character models later (say, something closer
to real photos of the two of you), replace those two `.glb` files and
update the bone name references in `js/runner.js` (search for
`buildCharacterFigure`, `instantiateModel`, and `mixamorigRightHand` /
`mixamorigLeftHand`) if the new rig uses different bone names.

## Running it locally

No build step, no npm install required. From this folder, run any static
file server, for example:

```
python3 -m http.server 8080
```

Then open `http://localhost:8080` in a browser. Opening `index.html`
directly by double-clicking it also works in most browsers, though a local
server is recommended (some browsers restrict certain APIs on `file://`).

## Deploying to Vercel

This is a plain static site, so it deploys as-is:

1. Push this folder to a GitHub repository (or use the Vercel CLI directly).
2. In Vercel, "Add New Project" and import the repository, or run
   `vercel` from inside this folder.
3. Leave the framework preset as "Other" and the build command empty,
   output directory as the project root. `vercel.json` is already
   included and handles the rest.
4. Deploy. `index.html` is the entry point.

## Project structure

```
index.html            entry point, all screens, script/style includes
css/
  style.css            design tokens, layout, shared components, all screens
  animations.css        keyframes and reusable animation classes
  game.css               Love Match specific styling
  runner.css             Together Run specific styling
  responsive.css        breakpoints, touch-safety, desktop framing
js/
  storage.js            save system (localStorage) + a tiny event bus
  audio.js               all music and sound effects, synthesized live
  messages.js            the romantic message engine (tiered, contextual)
  characters.js          SVG character renderer (cinematic/home/wardrobe)
  wardrobe.js             clothing catalog, unlock/equip logic
  levels.js                Love Match level data + Together Run world data
  animations.js          shared particle/confetti/celebration helpers
  match3.js                the Love Match engine (canvas rendered)
  runner.js                the Together Run engine (Three.js)
  memories.js             the memories scrapbook + unlock triggers
  rewards.js               milestone rewards and celebrations
  main.js                  boot sequence, router, cinematic, home, map, wardrobe UI, settings
  vendor/three.min.js    a pinned copy of Three.js (no CDN dependency)
  vendor/loaders/GLTFLoader.js, vendor/utils/{BufferGeometryUtils,SkeletonUtils}.js
                          Three.js's official model-loading addons, adapted from their
                          ES module form into plain classic scripts (see the top of each
                          file) so they work with the rest of this project's non-module
                          architecture, no bundler or import map required
assets/
  models/Xbot.glb, models/Fox.glb   real rigged 3D character models used by Together
                                     Run's runners and ambient NPCs (see "3D character
                                     models" above for what these are and why)
  images, sounds, music, textures   currently empty on purpose
```

## Adding real memories later

Everything in the "Our Memories" scrapbook is intentionally a placeholder,
though it's written to read like a real love note rather than a leftover
TODO, so an unlock still feels like something happened even before the
real details go in. Open `js/memories.js` and edit the `CATALOG` array:
change `title`, `date`, `note` (the short paragraph shown when a card is
opened), and the emoji `icon` for each entry (or swap the icon tile for a
real `<img>` if you want actual photos). Nothing else needs to change.

## Adding real audio later

Every sound and every music track is generated live with the Web Audio
API in `js/audio.js`, so the game works with zero audio files. To use
real recordings instead, drop files into `assets/sounds` or `assets/music`
and load them in `audio.js` (see the comments at the top of that file).

## A note on the build

This was built end to end in one sitting: full match-3 engine with combo
chains and three kinds of special pieces, a real 3D runner with lane
switching, jumping, sliding, a stumble-and-reunite mechanic instead of
instant game overs, 30 hand-tuned Love Match levels across 7 story
chapters, 7 Together Run worlds, a two-person wardrobe system, a save
system, and a message engine that reveals the story gradually instead of
all at once. It was tested with an automated headless browser pass
(navigation, gameplay, purchases, settings, save/reload) with zero
console errors before delivery.
