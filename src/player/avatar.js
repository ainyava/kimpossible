import { rocketPack } from './vehicles.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from '../utils/assets.js';
import { damp } from '../utils/math.js';

// Merge the little colored bricks on each joint into a single draw call.
export function createAvatar({ name, color }) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
  const ink = 0x242239, hair = 0x502e32, skin = 0xffb77d, white = 0xfff1cb;
  const pack = 0xc04928, gold = 0xffab32;
  const accents = [];

  function joint(x, y, bricks) {
    const ranges = [];
    let offset = 0;
    const geometry = mergeGeometries(bricks.map(([paint, x, y, z, w, h, d]) => {
      const box = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
      const count = box.attributes.position.count;
      const rgb = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
      const c = new THREE.Color(paint ?? color);
      for (let i = 0; i < count; i++) rgb.setXYZ(i, c.r, c.g, c.b);
      if (paint == null) ranges.push([offset, offset + count]);
      offset += count;
      box.setAttribute('color', rgb);
      return box;
    }));
    if (ranges.length) accents.push({ geometry, ranges });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x, y, 0);
    body.add(mesh);
    return mesh;
  }

  joint(0, 0, [
    [ink, 0, .56, 0, .51, .19, .35],
    [null, 0, .85, 0, .54, .52, .36],
    [white, 0, .86, -.185, .045, .44, .03],
    [gold, 0, 1.1, 0, .61, .12, .43],
    [pack, 0, .84, .25, .48, .48, .23],
    [gold, 0, .97, .29, .5, .15, .2],
    [ink, 0, .86, .38, .11, .13, .04],
    [white, 0, .87, .41, .07, .06, .03],
    [hair, 0, .71, .37, .36, .055, .025],
  ]);
  const face = [
    [skin, 0, 0, 0, .69, .54, .58],
    [hair, 0, .08, .21, .73, .49, .24],
    [hair, 0, .23, 0, .75, .19, .64],
    [null, 0, .34, 0, .82, .18, .74],
    [null, 0, .46, 0, .67, .1, .61],
    [ink, 0, .28, -.39, .78, .065, .29],
    [white, 0, .39, -.378, .16, .15, .025],
    [gold, 0, .39, -.4, .08, .08, .025],
    [ink, 0, .31, .38, .29, .06, .04],
    [hair, 0, -.14, -.301, .13, .035, .03],
  ];
  for (const s of [-1, 1]) face.push(
    [hair, s*.31, .08, -.12, .1, .25, .38],
    [skin, s*.36, -.05, 0, .09, .14, .14],
    [ink, s*.15, 0, -.3, .085, .14, .035],
    [white, s*.15, .035, -.322, .035, .04, .015],
    [0xe47a60, s*.236, -.095, -.3, .09, .045, .025],
    [hair, s*.21, -.16, .24, .13, .12, .14]
  );
  const head = joint(0, 1.4, face);
  const arms = [], legs = [];
  for (const s of [-1, 1]) {
    arms.push(joint(.378*s, 1.04, [
      [null, 0, -.14, 0, .2, .36, .29],
      [white, 0, -.315, 0, .21, .08, .3],
      [skin, 0, -.44, 0, .19, .18, .23],
    ]));
    legs.push(joint(.145*s, .54, [
      [0x324470, 0, -.19, 0, .235, .4, .28],
      [ink, 0, -.43, -.05, .26, .16, .4],
      [white, 0, -.51, -.05, .27, .06, .41],
    ]));
  }
  if (name) {
    const tag = nameTag(name, color);
    tag.position.y = 2.15;
    group.add(tag);
  }

  const { pack: rockets, flames } = rocketPack();
  rockets.position.set(0,.88,.42);
  rockets.visible = false;
  body.add(rockets);
  let phase = 0, stride = 0;
  function animate(player, dt) {
    const { climbing, boarded, moving, sprinting, onGround = true } = player;
    rockets.visible = !!player.rocket && !boarded;
    flames.visible = !onGround;
    flames.scale.y = .94 + .1*Math.sin(phase*3);
    const jumping = !onGround && !climbing && !boarded;
    stride = damp(stride, moving || climbing ? 1 : 0, 14, dt);
    phase += dt * (climbing ? 8 : sprinting ? 14 : 10);
    const swing = Math.sin(phase) * stride;
    body.position.y = boarded ? 0 : Math.abs(swing) * .052;
    head.rotation.z = boarded ? 0 : swing * .045;
    for (let i = 0; i < 2; i++) {
      const step = i ? swing : -swing;
      legs[i].rotation.x = boarded ? 1.48 : jumping ? (i ? .84 : -.4) : step * .7;
      arms[i].rotation.x = boarded ? 1.25 : climbing ? 2.6 - step*.5 : jumping ? 1.9 : -step*.78;
      arms[i].rotation.z = (i ? 1 : -1) * (jumping ? .65 : .07);
    }
  }

  function update(snap, dt) {
    group.position.lerp(target.fromArray(snap.pos), 1 - Math.exp(-12 * dt));
    const dy = snap.yaw - group.rotation.y;
    group.rotation.y += damp(0, Math.atan2(Math.sin(dy), Math.cos(dy)), 14, dt);
    animate(snap, dt);
  }
  const target = new THREE.Vector3();
  function setColor(value) {
    const c = new THREE.Color(value);
    for (const { geometry, ranges } of accents) {
      const rgb = geometry.attributes.color;
      for (const [start, end] of ranges) {
        for (let i = start; i < end; i++) rgb.setXYZ(i, c.r, c.g, c.b);
      }
      rgb.needsUpdate = true;
    }
  }
  return { group, update, animate, setColor };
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
