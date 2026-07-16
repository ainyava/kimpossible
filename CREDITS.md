# Credits & Licenses

## Engine & tooling
- **three.js** — MIT — https://threejs.org
- **Vite** — MIT — https://vitejs.dev
- **ws** (WebSocket client/server) — MIT — https://github.com/websockets/ws

## Assets
This build ships **no third-party binary assets** by default — all geometry, textures and audio
are generated procedurally in code (`src/utils/assets.js`, `src/effects/audio.js`).

The asset pipeline is wired to optionally use **CC0 / open-source** assets, which should be
recorded here when added:

| Slot | Suggested CC0 source | License |
|---|---|---|
| HDRI sky / reflections | Polyhaven — https://polyhaven.com/hdris | CC0 |
| PBR textures (grass/rock/bark/metal) | Polyhaven — https://polyhaven.com/textures | CC0 |
| Trees / rocks / cart / character GLTFs | Polyhaven models, Sketchfab (CC0), KayKit, Quaternius | CC0 / CC-BY |

When you add a real asset, drop it under `public/assets/{models,hdri,textures}/` and add a row
above with the exact name, source URL and license. CC-BY assets require attribution displayed
in-game or in this file.

## Your photos
Photos placed in `public/assets/billboards/` are **yours** — add your own credit/attribution as
needed. They are not redistributed unless you choose to publish the build.

## Code
Game code: MIT (see package.json). Pull requests welcome.
