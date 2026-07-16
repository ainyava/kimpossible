// Remote-player avatar: a lightweight procedural humanoid with a colored hat + nametag and a
// simple walk cycle. Interpolates toward the latest network snapshot for smooth remote motion.
import * as THREE from 'three';
import { canvasTexture } from '../utils/assets.js';
import { damp } from '../utils/math.js';

export function createAvatar({ name, color }) {
  const group = new THREE.Group();
  const col = new THREE.Color(color);

  const skin = new THREE.MeshStandardMaterial({ color: 0xe7bd95, roughness: 0.85 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0xc94f3a, roughness: 0.7 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x36456a, roughness: 0.85 });
  const hatMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.5, emissive: col, emissiveIntensity: 0.2 });

  const legL = limb(pants, 0.18, 0.85); legL.position.set(-0.13, 0.85, 0);
  const legR = limb(pants, 0.18, 0.85); legR.position.set(0.13, 0.85, 0);
  const armL = limb(shirt, 0.13, 0.6); armL.position.set(-0.34, 1.42, 0);
  const armR = limb(shirt, 0.13, 0.6); armR.position.set(0.34, 1.42, 0);
  const torso = mesh(new THREE.BoxGeometry(0.52, 0.58, 0.3), shirt); torso.position.y = 1.16;
  const head = mesh(new THREE.SphereGeometry(0.2, 16, 16), skin); head.position.y = 1.62;
  const hat = mesh(new THREE.SphereGeometry(0.215, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2), hatMat); hat.position.y = 1.62;

  group.add(legL, legR, armL, armR, torso, head, hat);

  const tag = nameTag(name, color);
  tag.position.set(0, 2.02, 0);
  group.add(tag);

  let phase = 0;
  function update(snap, dt) {
    group.position.x = damp(group.position.x, snap.pos[0], 12, dt);
    group.position.y = damp(group.position.y, snap.pos[1], 12, dt);
    group.position.z = damp(group.position.z, snap.pos[2], 12, dt);

    // shortest-arc yaw smoothing
    let dy = snap.yaw - group.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    group.rotation.y += damp(0, dy, 14, dt);

    const moving = snap.moving ? 1 : 0;
    phase += dt * (4 + moving * 5);
    const sw = Math.sin(phase) * 0.55 * moving;
    legL.rotation.x = sw; legR.rotation.x = -sw;
    armL.rotation.x = -sw * 0.8; armR.rotation.x = sw * 0.8;
    group.position.y += Math.abs(Math.sin(phase)) * 0.035 * moving; // subtle bob
  }

  return { group, update, setColor(c) { col.set(c); } };
}

function limb(mat, w, h) {
  const g = new THREE.Group();
  const m = mesh(new THREE.BoxGeometry(w, h, w), mat);
  m.position.y = -h / 2;
  g.add(m);
  return g;
}
function mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

function nameTag(name, color) {
  const tex = canvasTexture(256, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(8, 16, 12, 0.62)';
    roundRect(ctx, 6, 10, w - 12, h - 20, 12); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(w / 2, 16, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#eaf3ec';
    ctx.font = 'bold 30px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name, w / 2, h / 2 + 2);
  });
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(1.4, 0.35, 1);
  sp.renderOrder = 999;
  return sp;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
