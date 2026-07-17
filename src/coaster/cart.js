// The coaster cart: a procedural PBR car that follows the track spline with momentum +
// gravity-by-slope physics, driver-controlled throttle/brake, banking lean and a rider camera.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { woodTexture, metalTexture } from '../utils/assets.js';
import { clamp, damp } from '../utils/math.js';

const C = CONFIG.coaster;

export function createCart(track) {
  const group = buildCart();
  track.group.add(group); // keep it under the coaster group
  group.castShadow = true;

  const t0 = { value: 0 };
  let speed = C.idleSpeed;
  let lean = 0;

  // Reusable basis vectors.
  const bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3();
  const mat = new THREE.Matrix4();
  const prevTan = new THREE.Vector3();

  function sync(dt, driving, input) {
    if (driving) {
      // throttle / brake
      if (input.forward) speed += C.throttle * dt;
      else if (input.back) speed -= C.brake * dt;
      else speed -= C.drag * speed * dt; // passive drag toward idle

      // gravity by slope: tan.y > 0 uphill (slow down), < 0 downhill (speed up)
      const fr = track.frameAt(t0.value);
      speed += -fr.tan.y * C.gravityBoost * C.throttle * 0.45 * dt;

      speed = clamp(speed, C.idleSpeed, C.maxSpeed);
      t0.value = (t0.value + speed * C.speedScale * dt + 1) % 1;
    }

    const fr = track.frameAt(t0.value);
    // curvature sign/mag from change in tangent → banking lean
    if (prevTan.lengthSq() === 0) prevTan.copy(fr.tan);
    const curvature = Math.atan2(fr.tan.clone().cross(prevTan).length(), fr.tan.dot(prevTan));
    const sign = Math.sign(prevTan.clone().cross(fr.tan).y) || 1;
    prevTan.copy(fr.tan);

    const leanTarget = clamp(curvature * speed * 0.012 * sign, -0.5, 0.5);
    lean = damp(lean, leanTarget, 6, dt);

    // Place the cart: basis (right=bin, up=up, +Z=nose direction along tan), slight vertical bob.
    bx.copy(fr.bin); by.copy(fr.up); bz.copy(fr.tan);
    const bob = Math.sin(performance.now() * 0.02) * 0.015;
    const pos = fr.pos.clone().addScaledVector(fr.up, 0.35 + bob);
    mat.makeBasis(bx, by, bz);
    // additional roll around forward for thrill lean
    const rollQ = new THREE.Quaternion().setFromAxisAngle(bz, -lean);
    mat.multiply(new THREE.Matrix4().makeRotationFromQuaternion(rollQ));
    mat.setPosition(pos);
    group.matrixAutoUpdate = false;
    group.matrix.copy(mat);
    group.updateMatrixWorld(true);

    return { pos: pos.clone(), tan: fr.tan.clone(), up: fr.up.clone(), bin: fr.bin.clone(), speed, lean, t: t0.value };
  }

  return {
    group,
    sync,
    setT(t) { t0.value = ((t % 1) + 1) % 1; },
    getT() { return t0.value; },
    setSpeed(v) { speed = v; },
    getSpeed() { return speed; },
    reset() { t0.value = 0; speed = C.idleSpeed; lean = 0; prevTan.set(0, 0, 0); },
  };
}

function buildCart() {
  const g = new THREE.Group();

  const wood = new THREE.MeshStandardMaterial({ map: woodTexture('#8a5a2e', 2), roughness: 0.7, metalness: 0.05 });
  const trim = new THREE.MeshStandardMaterial({ map: metalTexture(2), roughness: 0.35, metalness: 0.85, color: 0xc9402a });
  const seat = new THREE.MeshStandardMaterial({ color: 0x6b2418, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1c1f, roughness: 0.6, metalness: 0.4 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf4c95d, roughness: 0.5, metalness: 0.55, emissive: 0x3a2a00, emissiveIntensity: 0.15 });

  // chassis
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 2.4), wood);
  body.position.y = 0.55; body.castShadow = true; g.add(body);
  // flared floor
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 2.6), dark);
  floor.position.y = 0.34; floor.castShadow = true; g.add(floor);
  // side panels (open carriage)
  for (const sx of [-0.78, 0.78]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 2.3), trim);
    side.position.set(sx, 0.78, 0); side.castShadow = true; g.add(side);
  }
  // front / back boards
  for (const sz of [-1.18, 1.18]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.62, 0.1), wood);
    b.position.set(0, 0.82, sz); b.castShadow = true; g.add(b);
  }
  // seats (two rows)
  for (const rz of [-0.35, 0.55]) {
    for (const sx of [-0.42, 0.42]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.6), seat);
      s.position.set(sx, 0.78, rz); s.add(new THREE.Object3D()); g.add(s);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.55, 0.08), seat);
      back.position.set(sx, 1.05, rz - 0.28); g.add(back);
    }
  }
  // top accent rail (gold)
  const rail = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 2.5), gold);
  rail.position.y = 1.12; g.add(rail);
  // headlight / nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.8, 8), trim);
  nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.7, 1.5); g.add(nose);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffcf80, emissiveIntensity: 1.2 }));
  lamp.position.set(0, 0.7, 1.86); g.add(lamp);
  // wheels (decorative, hugging the rails)
  const wheelGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.12, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const wx of [-0.7, 0.7]) for (const wz of [-0.9, 0.9]) {
    const w = new THREE.Mesh(wheelGeo, dark);
    w.position.set(wx, 0.18, wz); g.add(w);
  }

  return g;
}
