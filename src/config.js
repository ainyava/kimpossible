// Central tunables + asset manifest. Everything gameplay-affecting lives here so the
// world can be re-balanced in one place.

export const CONFIG = {
  world: {
    size: 620,            // world is [-size, size] on X/Z (half-extent)
    waterLevel: -2.2,
    seed: 1337,
  },

  player: {
    eyeHeight: 1.7,
    walkSpeed: 4.2,
    sprintSpeed: 8.5,
    accel: 22.0,
    airAccel: 3.0,
    jumpSpeed: 7.2,
    gravity: 22.0,
    radius: 0.45,
    maxFall: 40,
    climbSpeed: 2.6,
    ladderSlide: 1.8,
  },

  coaster: {
    // cart follows the curve parameter t in [0,1). speed is in "t per second" * SPEED_SCALE.
    speedScale: 0.016,     // converts m/s-ish throttle to curve-progress
    minSpeed: 1.2,
    maxSpeed: 34.0,
    idleSpeed: 0.3,        // gentle crawl when no input at station
    throttle: 11.0,        // accel from W
    brake: 16.0,           // decel from S
    gravityBoost: 1.6,     // how strongly downhill adds speed
    drag: 0.35,            // passive deceleration
    cartHeight: 2.0,       // camera seat height above track
    brakeLightsUp: 0.6,    // speed where lean/fov effects max out
  },

  net: {
    outboxHz: 20,          // snapshots per second
    interpDelay: 0.12,     // remote interpolation buffer (s)
    reconnectMs: 2500,
  },

  render: {
    pixelRatioMax: 1.25,
    shadowMapSize: 2048,
    fogNear: 60,
    fogFar: 460,
    toneMappingExposure: 0.78,
    environmentIntensity: 0.35,
  },

  // Warm-afternoon palette. Colors kept muted so the sky dome + IBL don't wash out to white.
  sky: {
    cycleMinutes: 20,
    top: '#2a5a9e',
    mid: '#6a9ec4',
    horizon: '#c4a870',
    sun: '#e8a860',
    fog: '#b2c4cd',
    ground: '#3d6234',
  },

  lighting: {
    sunIntensity: 1.45,
    hemiIntensity: 0.38,
    ambientIntensity: 0.08,
  },
};

// Asset manifest. Each entry can be fetched; missing/failed entries fall back to a
// procedural version built in utils/assets.js, so the game always boots.
export const ASSETS = {
  hdri: '/assets/hdri/sky.hdr',          // optional real HDRI (ships empty; fallback = procedural sky)
  billboards: '/assets/billboards',      // folder; manifest.json lists images (or auto 01..NN)
  sounds: {
    ambience: '/assets/sounds/forest.ogg',
    coasterClack: '/assets/sounds/clack.ogg',
    wind: '/assets/sounds/wind.ogg',
  },
};

// Friendly player color palette (assigned per-connection deterministically).
export const PLAYER_COLORS = [
  '#7cf0c0', '#f4c95d', '#f08a7c', '#8aa6ff', '#c79cf0', '#7cd8f0', '#f0a0c0', '#a8f06a',
];

export function pickColor(seedStr) {
  let h = 0;
  for (let i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) >>> 0;
  return PLAYER_COLORS[h % PLAYER_COLORS.length];
}
