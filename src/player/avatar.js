import { rocketPack } from './vehicles.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from '../utils/assets.js';
import { damp } from '../utils/math.js';

// Merge the little colored bricks on each joint into a single draw call.
export function createAvatar({ name, color, gender }) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  // Offset just the visible rig so paired poses never move the collision capsule.
  const pose = new THREE.Group();
  group.add(pose);
  pose.add(body);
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
    [hair, 0, -.14, -.301, .13, .035, .03],
  ];
  for (const s of [-1, 1]) face.push(
    [ink, s*.15, .108, -.3, .115, .026, .035],
    [skin, s*.36, -.05, 0, .09, .14, .14],
    [ink, s*.15, 0, -.3, .085, .14, .035],
    [white, s*.15, .035, -.322, .035, .04, .015],
    [0xe47a60, s*.236, -.095, -.3, .09, .045, .025],
    [0x198478, s*.15, -.034, -.32, .055, .05, .01]
  );
  const head = joint(0, 1.4, face);
  const cap = joint(0, 0, [
    [hair, 0, .08, .21, .73, .49, .24],
    [hair, 0, .23, 0, .75, .19, .64],
    [null, 0, .34, 0, .82, .18, .74],
    [null, 0, .46, 0, .67, .1, .61],
    [ink, 0, .28, -.39, .78, .065, .29],
    [white, 0, .39, -.378, .16, .15, .025],
    [gold, 0, .39, -.4, .08, .08, .025],
    [ink, 0, .31, .38, .29, .06, .04],
    ...[-1, 1].map(s => [hair, s*.31, .08, -.12, .1, .25, .38]),
  ]);
  const copper = 0xf36519, shade = 0xb83b1c, light = 0xffaa39;
  const bob = joint(0, 0, [
    [shade, 0, .04, .23, .76, .52, .26],
    [copper, 0, .22, 0, .79, .29, .68],
    [copper, -.04, .38, 0, .62, .13, .56],
    [light, -.1, .39, .27, .38, .06, .06],
    [copper, -.19, .18, -.32, .33, .13, .09],
    [copper, -.31, .1, -.32, .13, .13, .09],
    [light, -.16, .26, -.35, .18, .045, .05],
    ...[-1, 1].flatMap(s => [
      [copper, s*.36, .02, -.19, .1, .39, .23],
      [shade, s*.36, -.16, -.18, .09, .16, .15],
      [gold, s*.404, -.1, 0, .05, .08, .08],
    ]),
  ]);
  const tail = joint(.31, .2, [
    [0x28dcb3, 0, 0, 0, .19, .21, .19],
    [copper, .12, -.04, .09, .24, .26, .23],
    [copper, .18, -.23, .12, .23, .29, .21],
    [shade, .15, -.41, .12, .17, .15, .16],
    [copper, .08, -.5, .12, .15, .09, .13],
    [light, .18, -.1, .212, .064, .14, .03],
  ]);
  tail.position.z = .3;
  bob.add(tail);
  head.add(cap, bob);
  function setGender(value) {
    cap.visible = value === 'boy';
    bob.visible = !cap.visible;
  }
  setGender(gender);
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
    pose.add(tag);
  }

  const { pack: rockets, flames } = rocketPack();
  rockets.position.set(0,.88,.42);
  rockets.visible = false;
  body.add(rockets);
  const heart = joint(0, 0, [
    ...[1,3,5,7].map((w,i) => [0xff3965, 0, i*.055, 0, w*.055, .056, .055]),
    ...[-1,1].map(s => [0xff3965, s*.11, .22, 0, .165, .056, .055]),
    ...[-1,1].map(s => [0xff3965, s*.11, .275, 0, .055, .056, .055]),
  ]);
  heart.visible = heart.castShadow = false;
  const headRest = head.position.y;
  let phase = 0, stride = 0, breath = 0;
  function animate(player, dt) {
    const { climbing, moving, sprinting, onGround = true } = player;
    const boarded = player.boarded || player.sitting;
    rockets.visible = !!player.rocket && !boarded;
    flames.visible = !onGround;
    flames.scale.y = .94 + .1*Math.sin(phase*3);
    const jumping = !onGround && !climbing && !boarded;
    stride = damp(stride, moving || climbing ? 1 : 0, 14, dt);
    phase += dt * (climbing ? 8 : sprinting ? 14 : 10);
    const swing = Math.sin(phase) * stride;
    breath += dt * 2.5;
    const pair = !boarded && avatar.pair;
    const kiss = pair?.name === 'kiss';
    const ramp = pair ? Math.min(1, pair.time / .75, (3 - pair.time) / .65) : 0;
    const weight = ramp*ramp*(3 - 2*ramp);
    pose.position.set(0,0,0);
    pose.rotation.y = 0;
    if (pair) {
      const turn = pair.yaw - group.rotation.y;
      pose.rotation.y = Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, weight*2);
      pose.position.set(0, 0, kiss ? .42 : .29).applyAxisAngle(up, pair.yaw)
        .add(pair.center).sub(group.position).applyAxisAngle(up, -group.rotation.y).multiplyScalar(weight);
    }
    heart.visible = !!pair?.first && pair.time > .65;
    if (heart.visible) {
      heart.position.set(0, 2.26 + .24*(pair.time-.65), -.35);
      heart.rotation.y = pair.time*2;
      heart.scale.setScalar(weight * Math.min(1,(pair.time-.65)*4) * (1 + .12*Math.sin(pair.time*10)));
    }
    const gesture = player.emote;
    const t = Number.isFinite(gesture?.time) ? gesture.time : 0;
    const beat = Math.sin(t * Math.PI * 4);
    const dance = gesture?.name === 'dance' ? Math.sin(t * Math.PI * 2) : 0;
    const cheer = gesture?.name === 'cheer';
    const nod = gesture?.name === 'nod';
    const idle = !moving && !jumping && !climbing && !gesture;
    // Seating snaps immediately, including when boarding with a zero-length frame.
    const blend = boarded ? 1 : 1 - Math.exp(-19 * dt);
    body.position.y = boarded ? 0 : Math.abs(swing) * .052 +
      (cheer ? .2 * Math.max(0, beat) : .04 * Math.abs(dance));
    body.rotation.z += (-dance * .12 - body.rotation.z) * blend;
    body.rotation.y += (dance * .38 - body.rotation.y) * blend;
    head.rotation.x += ((nod ? -.23 * (1 - Math.cos(t * 10)) : 0) - head.rotation.x) * blend;
    head.position.y = headRest + (idle && !boarded ? .012 * Math.sin(breath) : 0);
    tail.rotation.x = boarded ? 0 : -.24 * Math.abs(swing);
    tail.rotation.z = boarded ? 0 : .18 * swing;
    head.rotation.z = boarded ? 0 : swing * .045 + weight*(kiss ? -.14 : -.32);
    head.position.x = kiss ? 0 : .29*weight;
    head.position.z = kiss ? -.104*weight : 0;
    head.rotation.y = kiss ? 0 : .42*weight;
    for (let i = 0; i < 2; i++) {
      const step = i ? swing : -swing;
      const side = i ? 1 : -1;
      const leg = boarded ? 1.48 : jumping ? (i ? .84 : -.4) :
        step * (sprinting ? .96 : .7) + Math.max(0, side * dance) * .72;
      let reach = boarded ? 1.25 : climbing ? 2.6 - step*.5 : jumping ? 1.9 : -step*.78;
      let spread = jumping ? .65 : .07;
      if (gesture?.name === 'wave' && i) spread = 2.27 + .42 * beat;
      if (cheer) spread = 2.18 + .32 * beat;
      if (gesture?.name === 'dance') {
        spread = 1.42 + side * dance * .82;
        reach = .45 * beat;
      }
      if (pair) {
        reach += ((kiss ? 1.03 : pair.first ? 1.68 : 1.31) - reach)*weight;
        spread += ((kiss ? -.17 : .08) - spread)*weight;
      }
      legs[i].rotation.x += (leg - legs[i].rotation.x) * blend;
      arms[i].rotation.x += (reach - arms[i].rotation.x) * blend;
      arms[i].rotation.z += (side * spread - arms[i].rotation.z) * blend;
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
  const up = new THREE.Vector3(0,1,0);
  const avatar = { group, update, animate, setColor, setGender, pair: null };
  return avatar;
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
