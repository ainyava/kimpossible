// The coaster boarding station: an elevated wooden platform at the track's start point,
// with stairs, railings, a roof and a sign. Provides the boarding zone used by the controller.
import * as THREE from 'three';
import { woodTexture, metalTexture } from '../utils/assets.js';
import { canvasTexture } from '../utils/assets.js';

export function createStation(scene, { track, heightAt, collision }) {
  const group = new THREE.Group();
  group.name = 'station';
  scene.add(group);

  const start = track.start.clone();
  const groundY = heightAt(start.x, start.z);
  const deckY = start.y - 0.3; // platform top just below the cart

  const wood = new THREE.MeshStandardMaterial({ map: woodTexture('#6b4a2b', 3), roughness: 0.85 });
  const post = new THREE.MeshStandardMaterial({ map: woodTexture('#4a3220', 1), roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ map: metalTexture(1), roughness: 0.4, metalness: 0.8, color: 0xb8bcc0 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x8a3b2a, roughness: 0.7, side: THREE.DoubleSide });

  const HALF = 3.2;

  // deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.4, HALF * 2), wood);
  deck.position.set(start.x, deckY, start.z);
  deck.receiveShadow = deck.castShadow = true;
  group.add(deck);

  // corner posts + roof
  const roofY = deckY + 3.4;
  for (const sx of [-HALF, HALF]) for (const sz of [-HALF, HALF]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.4, 7), post);
    p.position.set(start.x + sx, deckY + 1.7, start.z + sz);
    p.castShadow = true; group.add(p);
  }
  const roofMesh = new THREE.Mesh(new THREE.ConeGeometry(HALF * 1.9, 1.8, 4), roof);
  roofMesh.position.set(start.x, roofY + 1.0, start.z);
  roofMesh.rotation.y = Math.PI / 4;
  roofMesh.castShadow = true; group.add(roofMesh);

  // railings (with a gap facing -X for the stairs)
  const railMat = post;
  const railH = 1.0;
  const segs = [
    { from: [-HALF, -HALF], to: [HALF, -HALF] },
    { from: [HALF, -HALF], to: [HALF, HALF] },
    { from: [HALF, HALF], to: [-HALF, HALF] },
    { from: [-HALF, HALF], to: [-HALF, 0.9] },
    { from: [-HALF, -0.9], to: [-HALF, -HALF] },
  ];
  for (const s of segs) {
    const ax = start.x + s.from[0], az = start.z + s.from[1];
    const bx = start.x + s.to[0], bz = start.z + s.to[1];
    const len = Math.hypot(bx - ax, bz - az);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, railH, len), railMat);
    rail.position.set((ax + bx) / 2, deckY + railH / 2 + 0.2, (az + bz) / 2);
    rail.rotation.y = Math.atan2(bx - ax, bz - az);
    rail.castShadow = true; group.add(rail);
    // top cap rail
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, len), wood);
    top.position.set((ax + bx) / 2, deckY + railH + 0.25, (az + bz) / 2);
    top.rotation.y = rail.rotation.y; group.add(top);
  }

  // stairs down to the ground (facing -X)
  const steps = 8;
  const stepGeo = new THREE.BoxGeometry(1.6, 0.16, 0.4);
  const totalDrop = deckY - groundY;
  for (let i = 0; i < steps; i++) {
    const step = new THREE.Mesh(stepGeo, wood);
    const f = i / (steps - 1);
    step.position.set(start.x - HALF - 0.8 - i * 0.42, groundY + totalDrop * (1 - f), start.z);
    step.castShadow = step.receiveShadow = true;
    group.add(step);
  }

  // sign
  const signTex = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e7d9b8'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#3a2a17'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#3a2a17'; ctx.font = 'bold 56px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🎢 Memory Coaster', w / 2, h / 2 - 24);
    ctx.font = 'italic 30px Georgia, serif'; ctx.fillStyle = '#9a3b2a';
    ctx.fillText('Press  E  to ride', w / 2, h / 2 + 44);
  });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 0.12),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7 }));
  sign.position.set(start.x, deckY + 2.2, start.z + HALF + 0.4);
  group.add(sign);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.4, 6), post);
  beam.position.set(start.x, deckY + 1.4, start.z + HALF + 0.5); group.add(beam);

  if (collision) {
    for (const sx of [-HALF, HALF]) for (const sz of [-HALF, HALF]) {
      collision.add(start.x + sx, start.z + sz, 0.45);
    }
    // stairs footprint
    for (let i = 0; i < steps; i++) {
      collision.add(start.x - HALF - 0.8 - i * 0.42, start.z, 0.85);
    }
  }

  // Boarding zone (generous: anywhere near the platform, ground or deck).
  const boardZone = {
    center: new THREE.Vector3(start.x, 0, start.z),
    radius: 8.5,
  };
  // Where the player is dropped on exit (on the ground near the stairs).
  const exitPoint = new THREE.Vector3(start.x - HALF - 0.8, groundY, start.z);

  return { group, start, deckY, boardZone, exitPoint };
}
