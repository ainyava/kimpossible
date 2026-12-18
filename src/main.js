import { createMenu } from './ui/menu.js';
import { createActivities, fishingSpot } from './activities.js';
import { createMemoryTrail } from './ui/memories.js';
import { createLandmarks } from './world/landmarks.js';
// Kimpossible — bootstrap + main loop. Wires renderer, world, coaster, player, effects,
// networking and HUD into a single render loop. See README for controls and deployment.
import { createVehicles } from './player/vehicles.js';
import * as THREE from 'three';
import { createPairs } from './player/pairs.js';
import { createAvatar } from './player/avatar.js';
import { CONFIG, pickColor } from './config.js';
import { state, MODE, setMode } from './state.js';
import { heightAt, createTerrain } from './world/terrain.js';
import { createEnvironment } from './world/environment.js';
import { createLighting } from './world/lighting.js';
import { createClimate } from './world/climate.js';
import { createWildlife } from './world/wildlife.js';
import { createForest } from './world/forest.js';
import { createProps } from './world/props.js';
import { createTrack } from './coaster/track.js';
import { createStation } from './coaster/station.js';
import { createCart } from './coaster/cart.js';
import { createBillboards } from './billboards/billboards.js';
import { createParticles } from './effects/particles.js';
import { AudioEngine } from './effects/audio.js';
import { createPostprocessing } from './effects/postprocessing.js';
import { updateWind, windState } from './effects/wind.js';
import { createController } from './player/controller.js';
import { createCollisionWorld } from './player/collision.js';
import { createNetClient } from './net/client.js';
import { createHUD } from './ui/hud.js';
import { createLoading } from './ui/loading.js';
import { clamp, damp } from './utils/math.js';

const WATER = CONFIG.world.waterLevel;
const tick = () => new Promise((r) => requestAnimationFrame(r));

async function main() {
  const loading = createLoading();
  const hud = createHUD();
  hud.setNet(false);

  // ---- Renderer ----
  const canvas = document.createElement('canvas');
  document.getElementById('app').appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.pixelRatioMax));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CONFIG.render.toneMappingExposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 4000);
  camera.position.set(0, 6, 0);

  loading.set(0.04, 'Painting the sky…');
  const env = createEnvironment(renderer, scene);
  const lights = createLighting(scene, env.sunDir);

  loading.set(0.12, 'Sculpting terrain…');
  const terrain = createTerrain(scene);
  state.terrain = terrain;
  await tick();

  loading.set(0.24, 'Laying the coaster track…');
  const collision = createCollisionWorld();
  const track = createTrack(scene, { heightAt, collision });
  const station = createStation(scene, { track, heightAt, collision });
  const cart = createCart(track);

  // Forest/props must avoid the spawn/station clearings, the track corridor and the water.
  const isBlocked = (x, z) =>
    Math.hypot(x - fishingSpot.x, z - fishingSpot.z) < 9 ||
    Math.hypot(x, z) < 52 ||
    Math.hypot(x - station.start.x, z - station.start.z) < 22 ||
    track.nearTrack(x, z, 8.5) ||
    heightAt(x, z) < WATER + 0.6;

  loading.set(0.42, 'Planting the forest…');
  await tick();
  const grassBlocked = (x,z) => Math.hypot(x,z)<13 ||
    Math.hypot(x-fishingSpot.x,z-fishingSpot.z)<9 ||
    Math.hypot(x-station.start.x,z-station.start.z)<13 ||
    track.nearTrack(x,z,3);
  const forest = createForest(scene, { heightAt, isBlocked, collision, grassBlocked, surfaceY: terrain.surfaceY });
  const props = createProps(scene, { heightAt, collision });
  const landmarks = createLandmarks(scene, collision);
  const wildlife = createWildlife(scene, collision);

  loading.set(0.62, 'Hanging the billboards…');
  await tick();
  const billboards = await createBillboards(scene, {
    track,
    heightAt,
    onCaption: (photo) => hud.setCaption(photo),
    collision,
  });

  loading.set(0.8, 'Stirring up the wind…');
  await tick();
  const particles = createParticles(scene);
  const audio = new AudioEngine();
  state.audio = audio;
  const climate = createClimate(scene, forest, terrain, particles, audio);
  const post = createPostprocessing(renderer, scene, camera);

  loading.set(0.9, 'Tuning controls & connecting…');
  await tick();
  const controller = createController(camera, { heightAt, collision, station });

  // OutputPass handles tone mapping once at the end — skip per-material tonemapping in RenderPass.
  scene.traverse((obj) => {
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) m.toneMapped = false;
  });

  // Spawn the player under the welcome arch.
  state.player.pos.copy(props.spawn);
  state.player.pos.y = heightAt(props.spawn.x, props.spawn.z);
  state.player.yaw = Math.PI; // face +Z, into the forest toward the coaster
  camera.position.set(state.player.pos.x, state.player.pos.y + CONFIG.player.eyeHeight, state.player.pos.z);

  // ---- Networking ----
  let riders = [];
  const net = createNetClient(scene, {
    onRace: message => activities.receiveRace(message),
    onCar: message => vehicles.receive(message),
    seated: id => vehicles.seated(id) || riders.includes(id),
    onCoaster: (from, data) => {
      if (from !== riders[0]) return;
      cart.setT(data.t);
      cart.setSpeed(data.speed);
    },
    onInteract: (_, { riders: seats, pose, denied }) => {
      riders = seats;
      const previous = state.coaster.driverId;
      state.coaster.driverId = riders[0] ?? null;
      if (pose && previous !== state.net.id) {
        cart.setT(pose.t);
        cart.setSpeed(pose.speed);
      } else if (!riders.length && !state.coaster.boarded) cart.reset();
      if (denied && state.coaster.boarded) {
        exitCoaster();
        hud.toast('No coaster seat available.');
      } else if (state.coaster.boarded && riders.includes(state.net.id)) {
        if (previous !== riders[0] || riders.at(-1) === state.net.id)
          hud.toast(riders[0] === state.net.id ? 'You’re driving! W to throttle, S to brake.' : 'Riding along — enjoy the tour!');
      }
    },
    onPeersChanged: refreshPlayerList,
    onToast: (t) => hud.toast(t),
  });
  state.player.color = net.profile.color;
  const toy = createAvatar({ color: net.profile.color });
  toy.group.name = 'local-player';
  toy.group.rotation.y = state.player.facing;
  toy.group.position.copy(state.player.pos);
  scene.add(toy.group);
  const vehicles = createVehicles(scene, heightAt, collision, controller, net, toy, hud);
  const memories = createMemoryTrail(billboards.boards, props, camera, hud);
  const activities = createActivities(scene, camera, vehicles, net, hud);
  createMenu(controller, activities, memories, net.changeWorld);
  controller.update(0);

  // ---- Input: interact + click-to-lock ----
  window.addEventListener('keydown', (e) => { if (!e.repeat && e.code === 'KeyE') onInteractKey(); });
  renderer.domElement.addEventListener('click', () => {
    if (state.started && !state.pointerLocked && state.mode === MODE.ROAM) controller.lock();
  });

  function onInteractKey() {
    if (!state.started || document.querySelector("dialog[open]")) return;
    const action = cabinAction();
    if (action) return action.run();
    if (activities.interact() || vehicles.interact()) return;
    if (state.mode === MODE.ROAM) {
      const dz = Math.hypot(
        state.player.pos.x - station.boardZone.center.x,
        state.player.pos.z - station.boardZone.center.z
      );
      if (dz < station.boardZone.radius) board();
    } else if (state.mode === MODE.COASTER) {
      exitCoaster();
    }
  }

  function board() {
    const onDeck = station.surfaces.onDeck(state.player.pos.x, state.player.pos.z) &&
      state.player.pos.y >= station.deckTop - 0.35;
    if (!onDeck) {
      hud.toast('Climb the ladder to the boarding platform first.');
      return;
    }
    if (riders.length >= 4) return hud.toast('All four coaster seats are taken.');
    setMode(MODE.COASTER);
    state.coaster.boarded = true;
    state.coaster.camYaw = 0;
    state.coaster.camPitch = 0;
    state.player.vel.set(0, 0, 0);
    if (state.net.connected) net.sendInteract({ action: 'claim' });
    else hud.toast('You’re driving! W to throttle, S to brake.');
    refreshPlayerList();
  }

  function seatRider(avatar, index) {
    const group = avatar.group;
    if (group.parent !== cart.group) cart.group.add(group);
    group.visible = true;
    group.scale.setScalar(.78);
    group.position.set(index % 2 ? .42 : -.42, .83 - .54 * .78, index < 2 ? .55 : -.35);
    group.rotation.set(0, Math.PI, 0);
    avatar.animate({ boarded: true }, 0);
  }

  function exitCoaster() {
    if (state.net.connected) net.sendInteract({ action: 'release' });
    else cart.reset();
    setMode(MODE.ROAM);
    scene.add(toy.group);
    toy.group.scale.setScalar(1);
    state.coaster.boarded = false;
    state.player.pos.set(station.exitPoint.x, station.exitPoint.y, station.exitPoint.z);
    state.player.vel.set(0, 0, 0);
    camera.up.set(0, 1, 0);
    hud.toast('Safely back on the ground.');
    refreshPlayerList();
  }

  function refreshPlayerList() {
    const entries = [];
    entries.push({
      name: net.profile.name, color: net.profile.color, me: true,
      tag: state.mode === MODE.CAR ? 'in car' : state.coaster.boarded ? 'riding' : 'exploring',
    });
    for (const [id, p] of net.peers) {
      entries.push({ name: p.profile.name, color: p.profile.color, me: false, tag: vehicles.seated(id) ? 'in car' : p.snap?.boarded ? 'riding' : 'exploring' });
    }
    hud.setPlayers(entries);
    hud.setNet(state.net.connected);
  }

  // ---- Start gate (user gesture: audio unlock + pointer lock) ----
  loading.set(1, 'Ready');
  loading.hide();
  loading.showGate((playerName, gender) => {
    audio.unlock();
    state.started = true;
    controller.lock();
    if (playerName) {
      net.profile.name = playerName;
      net.profile.color = pickColor(playerName);
      state.player.color = net.profile.color;
      toy.setColor(net.profile.color);
    }
    net.profile.gender = gender;
    toy.setGender(gender);
    refreshPlayerList();
    net.connect();
    const welcomeMsg = playerName ? `Welcome, ${playerName}!` : 'Welcome!';
    hud.toast(`${welcomeMsg} Find the coaster station and press E to ride.`);
  });

  // ---- Loop state ----
  let last = performance.now();
  let stepDistance = 0;
  let coasterSendAcc = 0;
  let listAcc = 0;
  const viewer = new THREE.Vector3();
  const rideSeat = new THREE.Vector3();
  const rideLook = new THREE.Vector3();
  const rideFwd = new THREE.Vector3();

  function viewerPos() { return viewer.copy(camera.position); }

  function cabinAction() {
    if (state.mode === MODE.ROAM) return landmarks.cabin.action(state.player,net);
  }

  function updatePrompt() {
    const action = cabinAction();
    if (action) return hud.setPrompt("<b>E</b> · " + action.label);
    const prompt = vehicles.prompt();
    if (prompt) return hud.setPrompt(prompt);
    if (state.mode === MODE.ROAM) {
      const dx = state.player.pos.x - station.boardZone.center.x;
      const dz = state.player.pos.z - station.boardZone.center.z;
      const dist = Math.hypot(dx, dz);
      const onDeck = station.surfaces.onDeck(state.player.pos.x, state.player.pos.z) &&
        state.player.pos.y >= station.deckTop - 0.35;
      if (onDeck && dist < station.boardZone.radius) {
        hud.setPrompt('Press <b>E</b> to ride the coaster');
      } else if (station.surfaces.nearLadder(state.player.pos.x, state.player.pos.z) && !onDeck) {
        hud.setPrompt('Press <b>W</b> to climb the ladder');
      } else if (dist < station.boardZone.radius) {
        hud.setPrompt('Climb the ladder to the platform · then press <b>E</b> to ride');
      } else {
        hud.setPrompt(state.player.rocket ? 'Space rise · Q descend · WASD fly' : null);
      }
    } else {
      hud.setPrompt(state.net.connected && riders[0] !== state.net.id ? 'Passenger · <b>E</b> to get off' : '<b>W</b>/<b>↑</b> throttle · <b>S</b>/<b>↓</b> brake · <b>E</b> to get off');
    }
  }

  function rideCamera(fr, dt) {
    rideSeat.copy(fr.pos)
      .addScaledVector(fr.up, CONFIG.coaster.cartHeight)
      .addScaledVector(fr.tan, 0.2);

    camera.up.copy(fr.up);

    rideFwd.copy(fr.tan).applyAxisAngle(fr.up, state.coaster.camYaw);
    rideFwd.applyAxisAngle(fr.bin, state.coaster.camPitch);
    camera.position.copy(rideSeat).addScaledVector(rideFwd, -3.8).addScaledVector(fr.up, .7);
    rideLook.copy(rideSeat).addScaledVector(rideFwd, 1.5);
    camera.lookAt(rideLook);

    camera.rotateOnWorldAxis(fr.tan, -fr.lean * 0.35);

    const targetFov = 72 + clamp(fr.speed / CONFIG.coaster.maxSpeed, 0, 1) * 20;
    camera.fov = damp(camera.fov, targetFov, 4, dt);
    camera.updateProjectionMatrix();
  }

  const pairs = createPairs(toy, vehicles, hud, canEmote);
  const gestures = {
    Digit1: ['wave', 2], Digit2: ['cheer', 2.4],
    Digit3: ['dance', 4], Digit4: ['nod', 1.4],
  };
  function canEmote() {
    const p = state.player;
    return state.started && state.mode === MODE.ROAM && p.onGround && !p.sitting && !p.moving && !p.climbing;
  }
  window.addEventListener('keydown', e => {
    const gesture = gestures[e.code];
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey ||
        !canEmote() || document.querySelector('dialog[open]')) return;
    if (e.code === 'Digit5') return pairs.invite('hug');
    if (e.code === 'Digit6') return pairs.invite('kiss');
    if (!gesture) return;
    const [name, duration] = gesture;
    state.player.emote = { name, duration, time: 0 };
  });

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    state.time += dt;

    let effectSpeed = 0;

    if (state.mode !== MODE.COASTER) cart.sync(dt, false, {});
    riders.forEach((id, index) => {
      const peer = net.peers.get(id);
      if (peer) seatRider(peer.avatar, index);
    });
    const carSpeed = vehicles.update(dt);
    const emote = state.player.emote;
    if (emote) {
      emote.time += dt;
      if (!canEmote() || emote.time >= emote.duration) state.player.emote = null;
    }
    if (state.started) {
      if (state.mode === MODE.CAR) {
        effectSpeed = carSpeed;
      } else if (state.mode === MODE.ROAM) {
        const distance = controller.update(dt);
        toy.group.visible = distance > .85;
        toy.group.position.copy(state.player.pos);
        const turn = state.player.facing - toy.group.rotation.y;
        toy.group.rotation.y += damp(0, Math.atan2(Math.sin(turn), Math.cos(turn)), 18, dt);
        if (!canEmote()) state.player.emote = null;

        effectSpeed = state.player.vel.length();
        // footstep cadence
        stepDistance += effectSpeed * dt;
        const stride = state.player.sprinting ? 2.6 : 1.9;
        if (state.player.moving && stepDistance > stride) { stepDistance = 0; audio.footstep(state.player.sprinting); }
      } else {
        const seat = riders.indexOf(state.net.id);
        seatRider(toy, seat < 0 ? Math.min(riders.length, 3) : seat);
        const driving = !state.net.connected || seat === 0;
        const input = {
          forward: state.keys.has('KeyW') || state.keys.has('ArrowUp'),
          back: state.keys.has('KeyS') || state.keys.has('ArrowDown'),
        };
        const fr = cart.sync(dt, driving, input);
        if (driving) {
          coasterSendAcc += dt;
          if (coasterSendAcc > 0.08) { coasterSendAcc = 0; net.sendCoaster(cart.getT(), cart.getSpeed()); }
        }
        rideCamera(fr, dt);
        effectSpeed = fr.speed;
      }
    }

    const {clouds,mist} = climate(camera.position, dt);
    wildlife(dt, camera.position);
    updateWind(dt, { base: 0.25 + clouds * .45, speed: effectSpeed });

    const phase = env.update(camera.position, dt, clouds);
    scene.fog.near *= 1-mist*.98;
    scene.fog.far *= 1-mist*.86;
    lights.update(camera.position, phase);
    lights.sun.intensity *= 1 - clouds * .78;
    particles.update(dt, { night: phase.night, playerPos: viewerPos(), campfirePos: props.campfire.position, heightAt });
    props.update(dt, phase.night);
    landmarks.update(dt,state.time);
    if (state.started) memories.update();
    if (state.started) activities.update();
    billboards.update(viewerPos());

    audio.setWind(windState.strength * 0.6 + Math.min(effectSpeed, 34) * 0.02);
    audio.maybeBird(dt);
    audio.updateCoaster(dt, cart.getSpeed(), state.coaster.boarded);

    hud.setCrosshair(false);
    updatePrompt();
    hud.tickCaption(dt);
    if (state.mode === MODE.COASTER) hud.setSpeed(cart.getSpeed() * 3.6, cart.getSpeed() / CONFIG.coaster.maxSpeed);
    else if (state.mode === MODE.CAR) hud.setSpeed(carSpeed * 3.6, carSpeed / 20);
    else hud.hideSpeed();

    post.setSpeed(state.mode === MODE.COASTER ? cart.getSpeed() : 0);
    pairs.update();
    if (state.started && state.mode === MODE.ROAM) toy.animate(state.player, dt);
    net.update(dt);

    listAcc += dt;
    if (listAcc > 0.4) { listAcc = 0; refreshPlayerList(); }

    post.composer.render();
  }

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    post.setSize(w, h);
  });

  // Debug hook (handy for testing / tinkering in the console).
  if (typeof window !== 'undefined') {
    window.__kim = { vehicles, billboards, state, board, exitCoaster, cart, track, station, net, camera, scene, renderer, post };
  }

  requestAnimationFrame(loop);
}

main().catch((e) => {
  console.error(e);
  const el = document.getElementById('loadHint');
  if (el) el.textContent = 'Failed to start: ' + (e?.message || e);
});
