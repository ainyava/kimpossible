import * as THREE from 'three';
import { heightAt, sites, trailOffset } from './terrain.js';
import { CONFIG } from '../config.js';

// One batch for both species, including articulated heads and feet.
export function createWildlife(scene, collision) {
  const herd = [];
  function habitat(x,z,deer) {
    // Find a short clear run along the verge.
    for (let offset = 0; offset < 10; offset++) {
      const start = z + offset;
      let clear = true;
      for (let d = -1; d <= 5; d += .5) {
        const y = heightAt(x,start+d);
        if (y < CONFIG.world.waterLevel + .5 || collision.blocksCamera(x,y+.4,start+d)) {
          clear = false;
          break;
        }
      }
      if (clear) {
        herd.push({ x, start, deer, phase: herd.length * 3.71 });
        break;
      }
    }
  }
  habitat(-5,5,true);
  habitat(4,1,false);
  for (let z = 26; z < 390; z += 22) {
    const x = -trailOffset(0,z);
    habitat(x-7,z,true);
    habitat(x+6,z,false);
  }
  for (const {x,z} of sites) {
    habitat(x-10,z+5,true);
    habitat(x+10,z-9,false);
  }

  const batch = new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial(), herd.length * 24);
  batch.name = 'Woodland wildlife';
  batch.frustumCulled = false;
  batch.castShadow = batch.receiveShadow = true;
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(batch);
  const root = new THREE.Object3D(), part = new THREE.Object3D();
  const color = new THREE.Color();
  let n = 0;
  function box(tint,x,y,z,w,h,d) {
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    part.updateMatrix();
    part.matrix.premultiply(root.matrix);
    batch.setMatrixAt(n,part.matrix);
    batch.setColorAt(n++,color.set(tint));
  }

  const cream = 0xffefd5, black = 0x301c20;
  return (_, eye) => {
    const time = Date.now() / 1000;
    n = 0;
    for (const {x,start,deer,phase} of herd) {
      if (Math.hypot(x-eye.x,start-eye.z) > 85) continue;
      const cycle = (time + phase) % 16;
      const step = cycle % 8;
      const progress = THREE.MathUtils.smoothstep(step,0,4);
      const z = start + 4 * (cycle < 8 ? progress : 1-progress);
      const stride = Math.sin(progress * Math.PI * 8);
      const hop = deer ? 0 : .18 * Math.abs(stride);
      root.position.set(x,heightAt(x,z)+hop,z);
      root.rotation.y = Math.PI * (Math.floor(cycle/8) + THREE.MathUtils.smoothstep(step,6,8));
      root.scale.setScalar(deer ? 1 : .53);
      root.updateMatrix();
      const fur = deer ? 0xbc6336 : 0xe9d5bd;
      const body = deer ? .94 : .43;
      const head = body + (deer ? .55 : .32) + .05 * Math.sin(time*3+phase);
      box(fur,0,body,0,.57,.58,1.08);
      box(cream,0,body+.06,-.57,.22,.24,.21);
      box(fur,0,(head+body)/2,.4,.36,head-body+.18,.36);
      box(fur,0,head,.55,.49,.42,.49);
      box(cream,0,head-.1,.84,.32,.21,.19);
      box(black,0,head-.04,.95,.15,.1,.07);
      for (const side of [-1,1]) {
        box(black,.17*side,head+.04,.8,.084,.1,.04);
        box(fur,.18*side,head+(deer?.28:.47),.46,.14,deer?.24:.6,.13);
        if (!deer) box(0xf89196,.18*side,head+.47,.53,.075,.46,.025);
        for (const end of [-1,1]) {
          const leg = body-.16;
          box(fur,.18*side,leg/2,end*(.34+.16*stride*side),.14,leg,.17);
        }
        if (deer) for (const spot of [-1,0,1])
          box(cream,.29*side,body+.12,spot*.24,.02,.08,.09);
      }
    }
    batch.count = n;
    batch.instanceMatrix.needsUpdate = true;
    if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
  };
}
