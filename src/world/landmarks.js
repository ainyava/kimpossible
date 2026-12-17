import * as THREE from 'three';
import { heightAt, sites, trailOffset } from './terrain.js';

export function createLandmarks(scene, collision) {
  const timber = 0x633425, red = 0xb83f29, cream = 0xffdfa1, teal = 0x175957;
  const materials = new Map();
  function part(parent, geometry, color, x, y, z) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({
      color, flatShading: true, emissive: color === 0xffbd45 ? 0xff9218 : 0,
    }));
    const mesh = new THREE.Mesh(geometry, materials.get(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const box = (parent, color, x,y,z, w,h,d) =>
    part(parent, new THREE.BoxGeometry(w,h,d), color, x,y,z);
  const drum = (parent, color, y, top, base, h) =>
    part(parent, new THREE.CylinderGeometry(top,base,h,8), color, 0,y,0);

  function place(name, x, z, yaw) {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(x, heightAt(x,z), z);
    group.rotation.y = yaw;
    scene.add(group);
    return group;
  }

  function sign(x,z,yaw,lines) {
    const post = place('Trail sign', x,z,yaw);
    box(post,timber,0,1.35,0, .26,3.7,.26);
    collision.add(x,z,.2);
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 24 * lines.length;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#154844';
    ctx.fillRect(0,0,160,canvas.height);
    ctx.strokeStyle = ctx.fillStyle = '#ffdf95';
    ctx.strokeRect(2.5,2.5,155,canvas.height-5);
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'center';
    lines.forEach((line,i) => ctx.fillText(line,80,17+i*24));
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.NearestFilter;
    const h = lines.length * .72;
    box(post,timber,0,2.7,0, 5,h+.16,.32);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(4.8,h), new THREE.MeshBasicMaterial({map}));
    face.position.set(0,2.7,.17);
    post.add(face);
  }

  const [west,east,south] = sites;
  const mill = place(west.name,west.x,west.z,Math.PI/2);
  collision.add(west.x,west.z,3.6);
  drum(mill,cream,4,2.4,4,12);
  drum(mill,red,11.5,.25,3.3,3);
  box(mill,timber,0,1.3,3.5, 1.7,2.8,.4);
  const sails = new THREE.Group();
  sails.position.set(0,8,3.8);
  mill.add(sails);
  for (let i=0;i<4;i++) {
    const arm = new THREE.Group();
    arm.rotation.z = i*Math.PI/2;
    sails.add(arm);
    box(arm,timber,0,3,0, .24,6.2,.3);
    box(arm,cream,.72,4,0, 1.2,4,.16);
    box(arm,red,.72,5.8,0, 1.2,.42,.18);
  }
  box(sails,red,0,0,.25, 1,1,.6);

  const beacon = place(east.name,east.x,east.z,-Math.PI/2);
  collision.add(east.x,east.z,3);
  drum(beacon,cream,1,2.7,3.7,8);
  drum(beacon,red,7,2.3,2.7,4);
  drum(beacon,cream,11,1.9,2.3,4);
  drum(beacon,teal,13,3,3,.6);
  drum(beacon,0xffbd45,14.6,1.7,1.7,2.6);
  drum(beacon,teal,17,0,2.7,2.4);
  box(beacon,teal,0,1.5,3.25, 1.6,3,.4);
  for (const x of [-1.4,1.4]) for (const z of [-1.4,1.4])
    box(beacon,teal,x,14.6,z, .22,3,.22);

  const cabin = place(south.name,south.x,south.z,Math.PI);
  collision.add(south.x,south.z,.2,Infinity,-Infinity,4,3);
  box(cabin,timber,0,1,0, 8,6,6);
  box(cabin,red,2.8,5,-1, 1,5,1);
  box(cabin,teal,0,1.4,3, 1.6,3,.3);
  for (const side of [-1,1]) {
    box(cabin,teal,side*2.35,5,0, 5.85,.45,7.6).rotation.z = -side*.56;
    box(cabin,0xffbd45,side*2.5,2,3, 1.65,1.65,.2);
    box(cabin,timber,side*2.5,2,3.15, .12,1.65,.1);
    box(cabin,timber,side*2.5,2,3.15, 1.65,.12,.1);
  }
  for (let i=0;i<5;i++) box(cabin,0x985032,0,4.2+i*.45,0, 7-i*1.4,.46,6);

  sign(5,16,Math.PI,['FOREST LOOP','^  75 m']);
  sign(8-trailOffset(0,82),82,Math.PI,['< Ridge Light','^ Pine Cabin','Clover Mill >']);
  sign(-105,196,Math.PI/2,[west.name]);
  sign(129,196,-Math.PI/2,[east.name]);
  sign(20,320,Math.PI,[south.name]);
  sign(-8-trailOffset(0,294),294,0,['^ Welcome Arch']);
  return dt => { sails.rotation.z += dt * .38; };
}
