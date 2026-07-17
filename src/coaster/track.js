// The rollercoaster track: a closed CatmullRomCurve3 loop with hills, built as two rails
// (TubeGeometry) + instanced cross-ties + support columns down to the terrain.
// Exposes frame sampling (position/tangent/up/binormal) for the cart, and a fast
// distance-to-track query used by the forest scatter to keep trees off the rails.
import * as THREE from 'three';
import { metalTexture, woodTexture } from '../utils/assets.js';

const SEGS = 640;
const RAIL_OFFSET = 0.62;

export function createTrack(scene, { heightAt, collision }) {
  const group = new THREE.Group();
  group.name = 'coaster';
  scene.add(group);

  // Control points: a wandering loop with rolling hills that floats above the terrain.
  const N = 16;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 78 + Math.sin(a * 2) * 34 + Math.cos(a * 3 + 1) * 18;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r * 1.08 + 24;
    const baseY = heightAt(x, z);
    const lift = 11 + Math.sin(a * 3) * 9 + Math.cos(a) * 7 + (i % 4 === 0 ? 6 : 0);
    pts.push(new THREE.Vector3(x, baseY + lift, z));
  }

  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const length = curve.getLength();
  const frames = curve.computeFrenetFrames(SEGS, true);
  const { normals, binormals } = frames;

  // Frame sampling at arbitrary t in [0,1].
  function frameAt(t) {
    const tt = ((t % 1) + 1) % 1;
    const f = tt * SEGS;
    const i0 = Math.floor(f) % SEGS;
    const i1 = (i0 + 1) % SEGS;
    const k = f - Math.floor(f);
    const pos = curve.getPointAt(tt);
    const tan = curve.getTangentAt(tt).normalize();
    const bin = new THREE.Vector3().lerpVectors(binormals[i0], binormals[i1], k).normalize();
    const up = new THREE.Vector3().crossVectors(tan, bin).normalize();
    return { pos: pos.clone(), tan: tan.clone(), bin: bin.clone(), up: up.clone() };
  }

  // ---- Rails (two tubes offset along the binormal) ----
  const railMat = new THREE.MeshStandardMaterial({
    map: metalTexture(8), roughness: 0.45, metalness: 0.75, envMapIntensity: 0.45, color: 0xb8c0c8,
  });
  const railL = [], railR = [];
  for (let i = 0; i <= SEGS; i++) {
    const t = i / SEGS;
    const { pos, bin } = frameAt(t);
    const off = bin.clone().multiplyScalar(RAIL_OFFSET);
    railL.push(pos.clone().add(off));
    railR.push(pos.clone().sub(off));
  }
  const railLGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railL, true), SEGS, 0.085, 8, true);
  const railRGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railR, true), SEGS, 0.085, 8, true);
  const railLMesh = new THREE.Mesh(railLGeo, railMat);
  const railRMesh = new THREE.Mesh(railRGeo, railMat);
  railLMesh.castShadow = railRMesh.castShadow = true;
  railLMesh.receiveShadow = railRMesh.receiveShadow = true;
  group.add(railLMesh, railRMesh);

  // ---- Cross-ties (instanced) ----
  const tieGeo = new THREE.BoxGeometry(RAIL_OFFSET * 2 + 0.3, 0.12, 0.18);
  const tieMat = new THREE.MeshStandardMaterial({ map: woodTexture('#5a3c20', 1), roughness: 0.9, metalness: 0.0 });
  const TIE_COUNT = 220;
  const ties = new THREE.InstancedMesh(tieGeo, tieMat, TIE_COUNT);
  ties.castShadow = ties.receiveShadow = true;
  const m = new THREE.Matrix4();
  const bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < TIE_COUNT; i++) {
    const t = i / TIE_COUNT;
    const fr = frameAt(t);
    bx.copy(fr.bin); by.copy(fr.up); bz.copy(fr.tan); p.copy(fr.pos).addScaledVector(fr.up, -0.06);
    m.makeBasis(bx, by, bz); m.setPosition(p);
    ties.setMatrixAt(i, m);
  }
  ties.instanceMatrix.needsUpdate = true;
  group.add(ties);

  // ---- Support columns down to the ground ----
  const colGeo = new THREE.CylinderGeometry(0.12, 0.16, 1, 7);
  const colMat = new THREE.MeshStandardMaterial({ map: metalTexture(1), roughness: 0.5, metalness: 0.7, color: 0x9aa0a6 });
  const footingMat = new THREE.MeshStandardMaterial({ color: 0x6b6258, roughness: 1, flatShading: true });
  const SUP_COUNT = 60;
  const supports = [];
  for (let i = 0; i < SUP_COUNT; i++) {
    const t = i / SUP_COUNT;
    const fr = frameAt(t);
    const groundY = heightAt(fr.pos.x, fr.pos.z);
    const top = fr.pos.y - 0.1;
    const h = Math.max(0.5, top - groundY);
    const col = new THREE.Mesh(colGeo, colMat);
    col.scale.y = h;
    col.position.set(fr.pos.x, groundY + h / 2, fr.pos.z);
    col.castShadow = true;
    const footing = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.8), footingMat);
    footing.position.set(fr.pos.x, groundY + 0.15, fr.pos.z);
    footing.castShadow = true;
    group.add(col, footing);
    supports.push(col);
    if (collision) collision.add(fr.pos.x, fr.pos.z, 0.55);
  }

  // ---- Sampled XZ polyline for fast distance queries (forest scatter, etc.) ----
  const SAMPLES = 140;
  const sampled = [];
  for (let i = 0; i < SAMPLES; i++) {
    const pt = curve.getPointAt(i / SAMPLES);
    sampled.push({ x: pt.x, z: pt.z });
  }
  const CORRIDOR = 7.5;
  function distanceToTrack(x, z) {
    let best = Infinity;
    for (let i = 0; i < SAMPLES; i++) {
      const a = sampled[i], b = sampled[(i + 1) % SAMPLES];
      const d = segDist(x, z, a.x, a.z, b.x, b.z);
      if (d < best) best = d;
    }
    return best;
  }
  function nearTrack(x, z, dist = CORRIDOR) {
    return distanceToTrack(x, z) < dist;
  }

  return {
    group,
    curve,
    length,
    segs: SEGS,
    start: pts[0].clone(),
    frameAt,
    nearTrack,
    distanceToTrack,
    sampled,
  };
}

// Distance from point (px,pz) to segment (ax,az)-(bx,bz), in XZ.
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz || 1e-6;
  let t = ((px - ax) * dx + (pz - az) * dz) / l2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cz = az + t * dz;
  return Math.hypot(px - cx, pz - cz);
}
