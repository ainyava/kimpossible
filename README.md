# 🌲 Kimpossible — Forest Adventure

A fancy, browser-based **3D adventure game**. Freely explore an open-world forest, then board a
**rollercoaster** you can drive, riding past **billboards that showcase photos of your life**.
Built with **Three.js**, **Vite**, and **WebSockets** for **2-player** co-op exploration.

![controls](https://img.shields.io/badge/WASD-move) ![ride](https://img.shields.io/badge/E-ride)

## ✨ Features

- **Open world** — rolling procedural terrain, a lake, dense instanced forest, grass, rocks, a campfire, and a welcome arch.
- **Memory Coaster** — a spline track with hills, a controllable cart (throttle/brake, momentum + gravity), banking lean and a speed-reactive camera (FOV kick + thrill bloom).
- **Photo billboards** — the coaster tour passes framed billboards showing *your* photos with captions/years.
- **2-player over WebSockets** — see the other player's avatar + nametag roam in real time, and share the cart (one drives, the other rides along).
- **Day and night** — a full day takes 24 real minutes. Each real second advances the game by one minute. Adjust `sky.cycleMinutes` in `src/config.js` or preview a fixed hour with `?hour=6` (sunrise), `?hour=18` (sunset) or `?hour=0` (midnight). Remove the parameter to resume the cycle.
- **Atmosphere** — realistic atmospheric sky + image-based lighting, soft shadows, fog, **wind** (sways grass, drifts leaves, modulates audio), **fireflies**, campfire smoke, **synthesized audio** (forest ambience, birds, wind, footsteps, coaster clack), bloom + vignette postprocessing.

## 🚀 Quick start

```bash
npm install
npm run dev      # starts the WebSocket relay (:8080) + Vite dev server (:5173)
```

Open **http://localhost:5173**, click **Enter the forest**, and play.

**2-player test:** open the URL in a second browser tab (or another device on your LAN using
`http://<this-machine-ip>:5173`). You'll see each other. To use a remote relay, append
`?server=wss://your-relay-host` to the URL.

### Seasons and wildlife

The local calendar sets the Northern Hemisphere season. Spring begins in March, summer in June, autumn in September and winter in December. Morning mist gathers around dawn. Showers arrive every 150 seconds and turn to snow in winter. Every third nonwinter shower brings lightning and thunder. Trails collect puddles or snow that gradually fade after the weather clears. Watch for rabbits and deer along the trail and near landmarks. Online, the forest uses the relay clock and UTC calendar. The first player sets the initial world options. Anyone can change them for everyone, including players who join later. Settings reset when the last player leaves.

Preview with `?season=winter&weather=snow&hour=12`. Choose `spring`, `summer`, `autumn` or `winter` and `clear`, `mist`, `rain`, `storm` or `snow`. Use Esc → World settings to adjust these options live. A fixed time such as 06:30 uses `?hour=6.5`. Returning to automatic settings removes the corresponding parameters.

### Pine Cabin

Walk through the front doorway from the forest loop. Press **E** beside the hearth to light or extinguish the shared fire. Step back to the sofa and press **E** to sit or stand. Both seats face the fire. Rain and thunder soften indoors.

### Controls

| Action | Keys |
|---|---|
| Move | `W` `A` `S` `D` / arrows |
| Sprint | `Shift` |
| Orbit camera | Mouse (click to capture, `Esc` to open the menu) |
| Emote while standing still | `1` wave, `2` cheer, `3` dance, `4` nod |
| Hug or kiss | Stand close together and press `5` for a hug or `6` for a kiss. Your friend presses the same key within 8 seconds. Move to cancel. |
| Jump | `Space` |
| Memory trail gallery | Esc → Memory trail, click a photo to enlarge, arrow keys to browse |
| Enter or exit the nearest car | `E` |
| Drive, steer and brake | `W/S`, `A/D`, `Space` |
| Fish, race, hunt for treasure | Esc → Activities → select an activity and start it |
| Stop activity | `X` |
| Interact / Board / Exit coaster | `E` |
| Coaster throttle | `W` / `↑` |
| Coaster brake | `S` / `↓` |

## Memory trail

Follow the arrow in the upper left to find the campfire, Clover Mill, Pine Cabin and Ridge Light. The welcome arch unlocks your first photos automatically. Visit the other stops in any order on foot or by car. The gallery uses the billboard collection in manifest order. Discoveries are saved in this browser for this site. The world keeps moving while you browse.

## Forest activities

- **Race** — Take the red and blue cars near spawn. Each car seats a driver and a passenger. Both drivers start Race from Activities and follow the arrow to the checkered gate. The cars line up automatically. After the countdown, drive through all 16 gates in order. The first driver back wins. With no peers connected, run the course solo.
- **Fish** — Start Fishing to find the lake bank. On foot, press `E` to cast and again within 1.5 seconds of the bite.
- **Treasure** — Start Treasure hunt to track the map pieces at Clover Mill and Ridge Light. Friends can split up. Press `E` on foot near each marker, then open the chest by Pine Cabin.

## 🖼️ Add your life photos

Drop images into [`public/assets/billboards/`](public/assets/billboards/) — see
[`public/assets/billboards/README.txt`](public/assets/billboards/README.txt).

- **Easiest:** name them `01.jpg`, `02.jpg`, … (auto-detected, up to 20).
- **Richest:** edit `public/assets/billboards/manifest.json` to set captions + years.

In dev, just reload. For a production build, rebuild so new files are copied into `dist/`.

## 📦 Build & deploy

```bash
npm run build      # static bundle in dist/
npm run preview    # serve the production build locally
```

`dist/` is static — host it on Netlify, Vercel, GitHub Pages, etc.

**Web multiplayer** requires a WebSocket relay. `npm run build` creates the static site in
`dist/` and a standalone Node.js relay in `dist-server/relay.cjs`. To build only the relay,
run `npm run build:server`. Copy just `relay.cjs` to a Node.js host. It includes `ws`,
so you can start it without installing dependencies.

```bash
node relay.cjs
```

The relay listens on port 8080 by default. Set `PORT` to change it. For HTTPS sites,
configure your host or reverse proxy to forward secure WebSocket connections to the relay.

Then have players open your static site with `?server=wss://your-relay-host`. If the relay is
unreachable the game runs single-player automatically.

## 🎨 Assets

The world is **procedurally generated** (geometry + PBR textures in code) so it boots with zero
downloads and looks consistent everywhere. The asset pipeline (`src/utils/assets.js`) also
supports real CC0 **GLTF/HDR** assets via Draco/KTX2 loaders with graceful fallback — drop
models/HDRIs/textures into `public/assets/{models,hdri,textures}/` and wire them in. See
[`CREDITS.md`](CREDITS.md).

## 🧱 Project structure

```
src/
  main.js            bootstrap + render loop
  config.js          tunables + asset manifest
  state.js           shared mutable game state
  world/             environment, lighting, terrain, forest, props
  coaster/           track, cart, station
  billboards/        photo billboards (drop-in folder)
  player/            third-person controller, local and remote toy characters
  effects/           wind, particles, audio, postprocessing
  net/               WebSocket client + protocol
  ui/                HUD + loading screen
server/relay.mjs     2-player WebSocket relay
public/assets/       billboards (your photos) + optional models/hdri/textures/sounds
```

## 🛠️ Tech

Three.js · Vite · ws · Web Audio API · Pointer Lock API. MIT licensed.
