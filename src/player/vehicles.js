import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { state, MODE } from '../state.js';
import { damp } from '../utils/math.js';

const ink = 0x202433, red = 0xe34328, cream = 0xffe6af, steel = 0x8397a8;
const cube = new THREE.BoxGeometry();
const paints = new Map();
function brick(parent, color, x, y, z, w, h, d) {
  if (!paints.has(color)) paints.set(color, new THREE.MeshStandardMaterial({ color }));
  const mesh = new THREE.Mesh(cube, paints.get(color));
  mesh.position.set(x,y,z);
  mesh.scale.set(w,h,d);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

export function rocketPack() {
  const pack = new THREE.Group();
  brick(pack, ink, 0,0,0, .52,.42,.25);
  brick(pack, 0x36efff, 0,0,.13, .12,.25,.04);
  const flames = new THREE.Group();
  pack.add(flames);
  for (const side of [-1,1]) {
    const x = side * .22;
    brick(pack, cream, x,0,0, .21,.52,.29);
    brick(pack, red, x,.29,0, .16,.1,.22);
    brick(pack, red, x,-.12,0, .22,.09,.3);
    brick(pack, steel, x,-.3,0, .17,.1,.22);
    brick(flames, 0xff7428, x,-.48,0, .14,.3,.14);
    brick(flames, 0xffdb51, x,-.68,0, .08,.2,.08);
  }
  flames.visible = false;
  return { pack, flames };
}

function roadster(paint) {
  const car = new THREE.Group();
  brick(car, ink, 0,.39,0, 1.86,.24,3.35);
  brick(car, paint, 0,.62,0, 1.94,.34,3.45);
  brick(car, paint, 0,.87,-1.13, 1.9,.23,1.15);
  brick(car, paint, 0,.85,1.21, 1.9,.19,.95);
  brick(car, ink, 0,.81,.1, 1.72,.1,1.42);
  brick(car, steel, 0,1.23,-.58, 1.83,.07,.07);
  for (const s of [-1,1]) {
    brick(car, cream, .16*s,.993,-1.13, .17,.02,1.15);
    brick(car, cream, .16*s,.95,1.21, .17,.02,.95);
    brick(car, paint, s*.91,.88,.08, .15,.24,1.45);
    brick(car, steel, s*.87,1.08,-.58, .07,.35,.07);
    brick(car, 0x743c30, s*.44,1,.53, .69,.52,.17);
    brick(car, cream, s*.44,1.29,.53, .43,.16,.17);
    brick(car, cream, s*.72,.75,-1.74, .34,.2,.06);
    brick(car, 0xff8928, s*.72,.76,1.74, .35,.16,.06);
    brick(car, steel, 0,.44,s*1.74, 1.99,.13,.14);
    for (const z of [-1.12,1.12]) {
      brick(car, ink, s*.93,.37,z, .32,.74,.54);
      brick(car, ink, s*.93,.37,z, .32,.54,.74);
      brick(car, steel, s*1.1,.37,z, .05,.34,.34);
    }
  }
  return car;
}

export function createVehicles(scene, heightAt, collision, controller, net, toy, hud) {
  const pickup = rocketPack().pack;
  pickup.scale.setScalar(1.6);
  pickup.position.set(1.35,0,-3);
  scene.add(pickup);
  const p = state.player;
  const fleet = [red, 0x218ada].map((paint, carId) =>
    createCar(scene, heightAt, collision, controller, net, toy, hud, paint, carId));
  function selected() {
    if (state.mode === MODE.CAR) return fleet.find(v => v.riding());
    if (state.mode !== MODE.ROAM) return;
    return fleet.filter(v => v.distance() < 3.2).sort((a,b) => a.distance()-b.distance())[0];
  }
  const nearPack = () => state.mode === MODE.ROAM && pickup.visible && p.pos.distanceTo(pickup.position) < 2.2;
  return {
    car: fleet[0].car, cars: fleet.map(v => v.car), pickup,
    syncDriver: () => fleet.find(v => v.driving())?.sync(),
    driving: () => fleet.some(v => v.driving()),
    seated: id => fleet.some(v => v.seated(id)),
    receive(message) {
      if (message.carId == null) fleet.forEach(v => v.receive(message));
      else fleet[message.carId]?.receive(message);
    },
    interact() {
      if (!nearPack()) return selected()?.interact() ?? false;
      p.rocket = true;
      pickup.visible = false;
      hud.toast('Rocket pack equipped · Space to rise · Q to descend');
      return true;
    },
    prompt() {
      return nearPack() ? 'E · Equip rocket pack' : selected()?.prompt();
    },
    update(dt) {
      pickup.rotation.y += dt * 1.6;
      pickup.position.y = heightAt(1.35,-3) + 1 + .14*Math.sin(state.time*3);
      let speed = 0;
      for (const v of fleet) {
        const current = v.update(dt);
        if (v.riding()) speed = current;
      }
      return speed;
    },
  };
}

function createCar(scene, heightAt, collision, controller, net, toy, hud, paint, carId) {
  const car = roadster(paint);
  const x = carId ? 2.1 : -2.1;
  car.position.set(x, heightAt(x,4), 4);
  car.rotation.y = Math.PI;
  scene.add(car);
  const p = state.player;
  let aboard = false;
  const target = car.position.clone();
  let yaw = Math.PI, speed = 0, seats = [], elapsed = 0;
  let steering = 0;
  const localId = () => state.net.connected ? state.net.id : 'solo';
  const driving = () => seats[0] === localId();
  function receive(message) {
    const riding = aboard;
    aboard = message.seats.includes(localId());
    seats = message.seats;
    if (riding && !seats.includes(localId())) {
      target.copy(car.position);
      speed = 0;
    }
    if (message.pose) {
      const [x,z,heading,velocity] = message.pose;
      target.set(x,heightAt(x,z),z);
      yaw = heading;
      speed = velocity;
      if (message.grid || (!riding && !seats.length)) car.position.copy(target);
    }
    if (seats.includes(localId())) {
      state.mode = MODE.CAR;
      p.vel.set(0,0,0);
      p.moving = p.climbing = false;
    } else if (riding) {
      state.mode = MODE.ROAM;
      scene.add(toy.group);
      toy.group.scale.setScalar(1);
      for (const offset of [-1.8,1.8,2.4,-2.4]) {
        p.pos.set(offset,0,0).applyQuaternion(car.quaternion).add(car.position);
        collision.resolve(p.pos, CONFIG.player.radius);
        if (heightAt(p.pos.x,p.pos.z) > CONFIG.world.waterLevel && !nearCenter()) break;
      }
      p.pos.y = heightAt(p.pos.x,p.pos.z);
      p.onGround = true;
    }
  }
  function nearCenter() { return Math.hypot(p.pos.x-car.position.x, p.pos.z-car.position.z) < 1.35; }
  function interact() {
    const leaving = aboard;
    if (!leaving && seats.length === 2) hud.toast('Both seats are taken');
    else if (state.net.connected) net.send({ type: 'seat', carId, enter: !leaving });
    else receive({ seats: leaving ? [] : ['solo'] });
    return true;
  }
  function prompt() {
    if (state.mode === MODE.CAR) return driving() ? 'W/S drive · A/D steer · Space brake · E exit' : 'Passenger · E exit';
    if (state.mode !== MODE.ROAM) return;
    return seats.length === 2 ? 'Car full' : seats.length ? 'E · Ride along' :
      carId ? 'E · Drive blue car' : 'E · Drive red car';
  }

  function sync() {
    net.send({ type: 'car', carId, pose: [car.position.x,car.position.z,yaw,speed] });
  }
  const previous = new THREE.Vector3();
  function update(dt) {
    const pos = car.position;
    if (driving()) {
      const held = (key, arrow) => Number(state.keys.has(key) || state.keys.has(arrow));
      const throttle = held('KeyW','ArrowUp') - held('KeyS','ArrowDown');
      const turn = held('KeyA','ArrowLeft') - held('KeyD','ArrowRight');
      if (state.raceLocked) speed = 0;
      const braking = state.raceLocked || state.keys.has('Space') || throttle * speed < 0;
      if (braking) {
        speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - 24 * dt);
      } else if (throttle) {
        speed = damp(speed, throttle > 0 ? 20 : -8, throttle > 0 ? .92 : 1.5, dt);
      } else {
        speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - (3 + Math.abs(speed) * .5) * dt);
      }
      steering = damp(steering, turn, turn ? 9 : 15, dt);
      const turnRate = 2.2 / (1 + Math.abs(speed) * .045);
      yaw += steering * Math.tanh(speed / 5) * turnRate * dt;
      previous.copy(pos);
      pos.x -= Math.sin(yaw)*speed*dt;
      pos.z -= Math.cos(yaw)*speed*dt;
      const intendedX = pos.x, intendedZ = pos.z;
      collision.resolve(pos, 1.35);
      // Remove the component lost to an impact, preserving glancing motion.
      const lost = (pos.x - intendedX) * Math.sin(yaw) + (pos.z - intendedZ) * Math.cos(yaw);
      if (lost * speed > 0) speed -= Math.sign(speed) * Math.min(Math.abs(speed), Math.abs(lost) / dt);
      pos.y = heightAt(pos.x,pos.z);
      if (pos.y < CONFIG.world.waterLevel || Math.max(Math.abs(pos.x),Math.abs(pos.z)) > CONFIG.world.size-8) {
        pos.copy(previous);
        speed = 0;
      }
      target.copy(pos);
      elapsed += dt;
      if (elapsed >= 1/CONFIG.net.outboxHz) {
        elapsed = 0;
        sync();
      }
      car.rotation.y = yaw;
    } else {
      steering = 0;
      pos.lerp(target, 1-Math.exp(-16*dt));
      car.rotation.y = damp(car.rotation.y, yaw, 16, dt);
    }
    // Sample the ground along both axles and ease the chassis onto slopes.
    const sin = Math.sin(car.rotation.y), cos = Math.cos(car.rotation.y);
    const ground = (x,z) => heightAt(pos.x + x*cos + z*sin, pos.z - x*sin + z*cos);
    car.rotation.order = 'YXZ';
    car.rotation.x = damp(car.rotation.x, Math.atan2(ground(0,-1.12)-ground(0,1.12), 2.24), 12, dt);
    car.rotation.z = damp(car.rotation.z, Math.atan2(ground(.93,0)-ground(-.93,0), 1.86), 12, dt);
    seats.forEach((id,index) => {
      const avatar = id === localId() ? toy : net.peers.get(id)?.avatar;
      if (!avatar) return;
      if (avatar.group.parent !== car) car.add(avatar.group);
      avatar.group.visible = true;
      avatar.group.scale.setScalar(.85);
      avatar.group.position.set(index ? .44 : -.44,.4,.24);
      avatar.group.rotation.y = 0;
      avatar.animate({ boarded:true },dt);
    });
    if (aboard) {
      p.pos.copy(pos);
      p.facing = yaw;
      controller.driveCamera(dt, car.rotation.y, Math.abs(speed));
    }
    if (state.mode === MODE.ROAM && Math.abs(p.pos.y - pos.y) < 1.3 && nearCenter()) {
      const angle = Math.atan2(p.pos.z-pos.z, p.pos.x-pos.x);
      p.pos.x = pos.x + 1.35*Math.cos(angle);
      p.pos.z = pos.z + 1.35*Math.sin(angle);
      collision.resolve(p.pos, CONFIG.player.radius);
    }
    return Math.abs(speed);
  }
  return { driving, sync, car, riding: () => aboard, distance: () => p.pos.distanceTo(car.position), interact, update, prompt, receive, seated: id => seats.includes(id) };
}
