// The coaster boarding station: an elevated wooden platform at the track's start point,
// with a climbable ladder, railings, a roof and a sign.
import * as THREE from 'three';
import { woodTexture, metalTexture } from '../utils/assets.js';
import { canvasTexture } from '../utils/assets.js';

function inRect(x, z, cx, cz, halfW, halfD) {
  return Math.abs(x - cx) <= halfW && Math.abs(z - cz) <= halfD;
}

export function createStation(scene, { track, heightAt, collision }) {
  const group = new THREE.Group();
  group.name = 'station';
  scene.add(group);

  const start = track.start.clone();
  const groundY = heightAt(start.x, start.z);
  const deckY = start.y - 0.3; // platform top just below the cart
  const deckTop = deckY + 0.2;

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

  // railings (gap on -X side for the ladder)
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
    collision?.add((ax + bx) / 2, (az + bz) / 2, 0.07, deckTop + railH + 0.1,
      deckTop, Math.abs(ax - bx) / 2, Math.abs(az - bz) / 2);
    const len = Math.hypot(bx - ax, bz - az);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, railH, len), post);
    rail.position.set((ax + bx) / 2, deckY + railH / 2 + 0.2, (az + bz) / 2);
    rail.rotation.y = Math.atan2(bx - ax, bz - az);
    rail.castShadow = true; group.add(rail);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, len), wood);
    top.position.set((ax + bx) / 2, deckY + railH + 0.25, (az + bz) / 2);
    top.rotation.y = rail.rotation.y; group.add(top);
  }

  // climbable ladder against the -X platform edge
  const ladderX = start.x - HALF - 0.12;
  const ladderZ = start.z;
  const ladderHeight = deckTop - groundY;
  const ladderMat = metal;
  for (const side of [-0.34, 0.34]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, ladderHeight, 0.07), ladderMat);
    rail.position.set(ladderX, groundY + ladderHeight / 2, ladderZ + side);
    rail.castShadow = true;
    group.add(rail);
  }
  const rungCount = Math.max(2, Math.floor(ladderHeight / 0.42));
  for (let i = 0; i <= rungCount; i++) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.72), ladderMat);
    rung.position.set(ladderX, groundY + (i / rungCount) * ladderHeight, ladderZ);
    group.add(rung);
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
    // Corner posts only — leave ladder approach open.
    for (const sx of [-HALF, HALF]) for (const sz of [-HALF, HALF]) {
      collision.add(start.x + sx, start.z + sz, 0.14, roofY, deckY);
    }
  }

  const deckBounds = {
    minX: start.x - HALF,
    maxX: start.x + HALF,
    minZ: start.z - HALF,
    maxZ: start.z + HALF,
  };

  const ladder = {
    x: ladderX,
    z: ladderZ,
    halfW: 0.42,
    halfD: 0.55,
    bottomY: groundY,
    topY: deckTop,
  };

  const surfaces = {
    deckTop,
    deckBounds,
    ladder,

    onDeck(x, z) {
      return x >= deckBounds.minX && x <= deckBounds.maxX &&
        z >= deckBounds.minZ && z <= deckBounds.maxZ;
    },

    onLadder(x, z, y) {
      if (!inRect(x, z, ladder.x, ladder.z, ladder.halfD, ladder.halfW)) return false;
      return y >= ladder.bottomY - 0.5 && y <= ladder.topY + 0.35;
    },

    nearLadder(x, z) {
      return inRect(x, z, ladder.x, ladder.z, ladder.halfD + 0.8, ladder.halfW + 0.6);
    },

    supportY(x, z, feetY) {
      let y = heightAt(x, z);
      if (feetY >= deckTop - 1e-6 && surfaces.onDeck(x, z)) y = Math.max(y, deckTop);
      return y;
    },
  };

  const boardZone = {
    center: new THREE.Vector3(start.x, 0, start.z),
    radius: 8.5,
    deckOnly: false,
  };

  const exitPoint = new THREE.Vector3(start.x - HALF - 0.8, groundY, start.z);

  return { group, start, deckY, deckTop, boardZone, exitPoint, surfaces };
}
