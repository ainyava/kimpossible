import { onRoad } from '../world/terrain.js';
// The rollercoaster track: a closed CatmullRomCurve3 loop with hills, built as two rails
// (TubeGeometry) + instanced cross-ties + support columns down to the terrain.
// Exposes frame sampling (position/tangent/up/binormal) for the cart, and a fast
// distance-to-track query used by the forest scatter to keep trees off the rails.
import * as THREE from 'three';
import { metalTexture, woodTexture } from '../utils/assets.js';

const SEGS = 640;
const RAIL_OFFSET = 0.62;
const MIN_CLEARANCE = 4.0;
const TRACK_CTRL = 96;
const _worldUp = new THREE.Vector3(0, 1, 0);
const _bin = new THREE.Vector3();
const _up = new THREE.Vector3();

function liftCurve(curve, heightAt) {
  // Resample + clamp Y, then rebuild — CatmullRom can dip below control points between samples.
  const DENSE = 512;
  const samples = [];
  for (let i = 0; i < DENSE; i++) {
    const p = curve.getPointAt(i / DENSE);
    const minY = heightAt(p.x, p.z) + MIN_CLEARANCE;
    samples.push(new THREE.Vector3(p.x, Math.max(p.y, minY), p.z));
  }
  const ctrl = [];
  for (let i = 0; i < TRACK_CTRL; i++) {
    ctrl.push(samples[Math.floor((i / TRACK_CTRL) * DENSE)]);
  }
  return new THREE.CatmullRomCurve3(ctrl, true, 'catmullrom', 0.35);
}

function buildCurve(heightAt) {
  const N = 16;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 78 + Math.sin(a * 2) * 34 + Math.cos(a * 3 + 1) * 18;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r * 1.08 + 24;
    const baseY = heightAt(x, z);
    const lift = 14 + Math.sin(a * 3) * 8 + Math.cos(a) * 6 + (i % 4 === 0 ? 5 : 0);
    pts.push(new THREE.Vector3(x, baseY + lift, z));
  }
  let curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.35);
  for (let i = 0; i < 5; i++) curve = liftCurve(curve, heightAt);
  return curve;
}

function trackFrame(curve, heightAt, t) {
  const tt = ((t % 1) + 1) % 1;
  const pos = curve.getPointAt(tt);
  const minY = heightAt(pos.x, pos.z) + MIN_CLEARANCE;
  if (pos.y < minY) pos.y = minY;

  const tan = curve.getTangentAt(tt).normalize();
  _bin.crossVectors(tan, _worldUp);
  if (_bin.lengthSq() < 1e-4) _bin.set(1, 0, 0);
  _bin.normalize();
  _up.crossVectors(_bin, tan).normalize();
  return { pos: pos.clone(), tan: tan.clone(), bin: _bin.clone(), up: _up.clone() };
}

export function createTrack(scene, { heightAt, collision }) {
  const group = new THREE.Group();
  group.name = 'coaster';
  scene.add(group);

  // Control points: a wandering loop with rolling hills that floats above the terrain.
  const curve = buildCurve(heightAt);
  const length = curve.getLength();

  // Frame sampling at arbitrary t in [0,1] — world-up aligned so the cart never twists/flips.
  function frameAt(t) {
    return trackFrame(curve, heightAt, t);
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
  const railLGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railL, true, 'catmullrom', 0.35), SEGS, 0.085, 8, true);
  const railRGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railR, true, 'catmullrom', 0.35), SEGS, 0.085, 8, true);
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
    if (onRoad(fr.pos.x, fr.pos.z)) continue;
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
    collision?.add(fr.pos.x, fr.pos.z, 0.16, groundY + h);
    collision?.add(fr.pos.x, fr.pos.z, 0.43, groundY + 0.3);
    // A transverse steel cap carries both rails over the narrow mast.
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 0.32), colMat);
    cap.position.copy(fr.pos);
    cap.position.y = top - 0.11;
    cap.rotation.y = Math.atan2(-fr.bin.z, fr.bin.x);
    cap.castShadow = true;
    group.add(cap);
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
    start: trackFrame(curve, heightAt, 0).pos,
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
