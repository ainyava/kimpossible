import { gates, atGate } from './course.js';
import * as THREE from 'three';
import { state, MODE } from './state.js';
import { heightAt, sites } from './world/terrain.js';
import { CONFIG } from './config.js';

export const fishingSpot = { x: 137, z: -112 };
const [mill, light, cabin] = sites;
const caches = [
  { x: mill.x + 7, z: mill.z },
  { x: light.x - 7, z: light.z },
  { x: cabin.x - 8, z: cabin.z - 5 },
];
const gold = 0xffc34b, green = 0x12675b;
function block(parent, color, x,y,z, w,h,d) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),
    new THREE.MeshBasicMaterial({ color }));
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}
function place(group, point) {
  group.position.set(point.x, heightAt(point.x,point.z), point.z);
}

function createGate(scene) {
  const gate = new THREE.Group();
  scene.add(gate);
  for (const x of [-7,7]) {
    block(gate,green,x,1,0,.4,8,.4);
    block(gate,gold,x,4.6,0,.6,.7,.6);
  }
  for (let i=0;i<20;i++) for (let j=0;j<2;j++)
    block(gate,(i+j)%2 ? green : 0xffefbf,(i-9.5)*.7,5+j*.7,0,.7,.7,.3);
  return gate;
}

function createFloat(scene) {
  const bobber = new THREE.Group();
  block(bobber,0xff4829,0,.18,0,.22,.28,.22);
  block(bobber,0xfffadc,0,0,0,.24,.14,.24);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(), new THREE.Vector3(),
  ]), new THREE.LineBasicMaterial({ color:0xfff5cf }));
  line.frustumCulled = false;
  scene.add(line,bobber);
  return (pos, bite) => {
    line.visible = bobber.visible = !!pos;
    if (!pos) return;
    const p = bobber.position;
    p.set(pos.x+6, CONFIG.world.waterLevel + .08 +
      (bite ? .24*Math.sin(state.time*23) : .04*Math.sin(state.time*4)), pos.z-6);
    const points = line.geometry.attributes.position;
    points.setXYZ(0,pos.x,pos.y+1,pos.z);
    points.setXYZ(1,p.x,p.y+.23,p.z);
    points.needsUpdate = true;
  };
}

export function createActivities(scene, camera, vehicles, net, hud) {
  const panel = document.createElement('div');
  panel.id = 'activities';
  panel.style.cssText = 'position:absolute;left:16px;top:82px;padding:6px 10px;background:#153c37ed;color:#ffe4a0;border:2px solid #edc87e;box-shadow:3px 3px #10241f;font:bold 13px/1.5 monospace;white-space:pre-line;max-width:85vw';
  panel.hidden = true;
  document.querySelector('#hud').append(panel);
  const gate = createGate(scene);
  const chest = new THREE.Group();
  scene.add(chest);
  block(chest,0x874125,0,.48,0,1.55,.96,1);
  block(chest,gold,0,.7,0,1.6,.12,1.04);
  for (const x of [-.56,.56]) block(chest,gold,x,.5,0,.13,1.04,1.06);
  block(chest,gold,0,.64,.55,.3,.34,.12);
  const gem = block(scene,gold,0,0,0,.64,.64,.64);
  gem.rotation.z = Math.PI/4;
  const drawFloat = createFloat(scene);
  const direction = new THREE.Vector3();
  const player = state.player;
  const distance = point => Math.hypot(player.pos.x-point.x, player.pos.z-point.z);
  const onFoot = () => state.mode === MODE.ROAM && player.onGround && !player.climbing;
  const stats = state.activities = { round: 0, pieces: 0, fish: 0 };
  let casting = false;
  const saveKey = 'kimpossible:activities:v1';
  try {
    const saved = JSON.parse(localStorage.getItem(saveKey));
    if (saved) {
      stats.fish = saved.fish;
    }
  } catch { /* Optional storage */ }
  function save() {
    try { localStorage.setItem(saveKey, JSON.stringify({ fish: stats.fish })); }
    catch { /* Optional storage */ }
  }
  let mode = '', gateIndex = 0, start = 0, bite = 0;
  const seconds = ms => (ms/1000).toFixed(2) + 's';
  let phase = '';
  function stop(message) {
    if (phase) net.send({ type:'race', action:'cancel' });
    phase = '';
    state.raceLocked = false;
    mode = '';
    casting = false;
    gateIndex = 0;
    if (message) hud.toast(message);
  }
  function cast(now) {
    if (!onFoot() || distance(fishingSpot)>4) return;
    if (!casting) {
      casting = true;
      bite = now + 1800 + Math.random()*3200;
      return;
    }
    casting = false;
    if (now < bite || now > bite+1500) return hud.toast('The fish got away!');
    const roll = Math.random();
    const fish = roll < .08 ? 'Golden koi' : roll < .4 ? 'Rainbow trout' : 'Silver perch';
    stats.fish++;
    save();
    hud.toast(fish + ' · ' + (15 + Math.floor(Math.random()*46)) + ' cm');
  }
  function targetCache() {
    if (stats.pieces === 3) return 2;
    if (stats.pieces === 1) return 1;
    if (stats.pieces === 2) return 0;
    return distance(caches[0]) <= distance(caches[1]) ? 0 : 1;
  }
  window.addEventListener('keydown', e => {
    if (!state.started || e.repeat || e.ctrlKey || e.metaKey || e.altKey ||
        state.mode === MODE.COASTER || document.querySelector('dialog[open]')) return;
    if (e.code === 'KeyX') return stop();
  });

  function select(next) {
    if (mode === next) return;
    stop();
    mode = next;
  }

  function interact() {
    if (!onFoot()) return false;
    if (mode === 'F' && distance(fishingSpot) <= 4) {
      cast(performance.now());
      return true;
    }
    if (mode === 'T') {
      const i = targetCache();
      if (distance(caches[i]) > 4) return;
      if (i === 2) {
        stats.round++;
        stats.pieces = 0;
        player.emote = { name:'cheer', duration:2.4, time:0 };
        stop('Treasure found! The golden pinecone is yours.');
        return true;
      }
      stats.pieces |= 1 << i;
      hud.toast(stats.pieces === 3 ? 'Map complete! Search Pine Cabin.' : 'Half a map! Find the other half.');
      return true;
    }
    return false;
  }

  function guide(point) {
    camera.getWorldDirection(direction);
    const angle = Math.atan2(point.x-player.pos.x, player.pos.z-point.z)
      - Math.atan2(direction.x,-direction.z);
    return '↑↗→↘↓↙←↖'[(Math.round(angle*4/Math.PI)+8)%8] + ' ' + Math.round(distance(point)) + ' m';
  }
  function receiveRace(message) {
    if (!phase || !message.drivers.includes(state.net.id)) return;
    phase = message.phase;
    if (phase === 'end') {
      phase = '';
      stop(message.winner == null ? 'Race cancelled' :
        message.winner === state.net.id ? 'You won the race!' : 'Your friend won the race!');
    } else if (phase === 'countdown') {
      start = performance.now();
    } else if (phase === 'go') {
      state.raceLocked = false;
      start = performance.now();
      gateIndex = 1;
      hud.toast('GO!');
    } else if (phase === 'gate') {
      gateIndex = message.index;
      phase = 'go';
    }
  }

  function race(now) {
    if ((gateIndex || phase) && (!vehicles.driving() || (phase && !state.net.connected))) {
      stop('Race cancelled');
      return '';
    }
    if (!phase && vehicles.driving() && atGate(player.pos.x,player.pos.z,gateIndex)) {
      if (!gateIndex && state.net.connected && net.peers.size) {
        phase = 'waiting';
        state.raceLocked = true;
        vehicles.syncDriver();
        net.send({ type:'race', action:'ready' });
      } else {
        if (!gateIndex) start = now;
        if (++gateIndex > gates.length) {
          stop('Finished in ' + seconds(now-start));
          return '';
        }
      }
    }
    const point = gates[gateIndex % gates.length];
    place(gate,point);
    gate.rotation.y = Math.PI/2 - point.angle;
    if (phase === 'waiting') return 'Waiting for second driver at start';
    if (phase === 'countdown') return 'Ready · '+Math.max(1,Math.ceil(3-(now-start)/1000));
    const label = gateIndex ? 'Gate '+gateIndex+'/'+gates.length+' · '+seconds(now-start)
      : vehicles.driving() ? 'Drive through start' : 'Take the driver’s seat';
    return label+' · '+guide(point);
  }

  function update() {
    const now = performance.now();
    let friendsFish = 0;
    for (const peer of net.peers.values()) {
      const other = peer.snap?.activities;
      if (!other) continue;
      if (Number.isSafeInteger(other.round) && other.round > stats.round) {
        stats.round = other.round;
        stats.pieces = 0;
        if (mode === 'T') stop('Your teammate found the treasure!');
      }
      if (other.round === stats.round) stats.pieces |= other.pieces & 3;
      friendsFish += Number(other.fish) || 0;
    }
    if (state.mode === MODE.COASTER) stop();
    let text = '[Esc] Menu';
    gate.visible = chest.visible = gem.visible = false;
    if (mode === 'R') {
      text = race(now);
      gate.visible = !!mode;
    } else if (mode === 'F') {
      const ready = onFoot() && distance(fishingSpot)<=4;
      if (casting && (!ready || now > bite+1500)) {
        casting = false;
        hud.toast('The fish got away!');
      }
      if (!casting) {
        place(gem,fishingSpot);
        gem.visible = true;
      }
      text = !ready ? 'Lake bank · On foot · '+guide(fishingSpot)
        : !casting ? '[E] Cast line' : now < bite ? 'Waiting for a bite…' : '[E] REEL IN!';
      text += '\nCaught '+stats.fish + (net.peers.size ? ' · Friends '+friendsFish : '');
    } else if (mode === 'T') {
      const i = targetCache(), point = caches[i];
      const near = distance(point)<=4 && onFoot();
      text = ['Follow the turning sails','Find the striped beacon','Look west of the cabin'][i] +
        '\n' + (near ? '[E] '+(i===2?'Open chest':'Take map piece') : 'Search on foot · '+guide(point));
      place(gem,point);
      gem.visible = true;
      chest.visible = i===2;
      if (chest.visible) place(chest,point);
    }
    drawFloat(casting && player.pos, now>=bite);
    if (gem.visible) {
      gem.position.y += 2.4 + .25*Math.sin(state.time*3);
      gem.rotation.y = state.time*2;
    }
    panel.hidden = state.mode === MODE.COASTER;
    if (mode) text += '  [X] Stop';
    if (panel.textContent !== text) panel.textContent = text;
  }
  return { update, receiveRace, interact, select, get mode() { return mode; } };
}
