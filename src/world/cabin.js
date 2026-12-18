import * as THREE from 'three';
import { settings } from './settings.js';
import { cabinFloor, sites } from './terrain.js';

const site = sites[2];
export function sheltered(x,y,z) {
  return y < cabinFloor+4 && Math.abs(x-site.x)<4 && Math.abs(z-site.z)<3;
}

export function furnishCabin(room, collision, box) {
  const {x,y,z} = room.position;
  const block = (color,...args) => box(room,color,...args);
  const wall = (dx,dz,w,d,top=4,bottom=-2) =>
    collision.add(x+dx,z+dz,.12,y+top,y+bottom,w/2,d/2);
  const oak=0x985032, trim=0x50291f, green=0x175957, cream=0xffdfa1;
  for (let i=0;i<15;i++) block(i%2?0xa66641:0xb8784a,0,-.045,i*.4-2.8,8,.16,.395);
  block(oak,0,1,3,8,6,.24);
  wall(0,3,8,0);
  block(oak,0,3.4,-3,2,1.2,.24);
  wall(0,-3,2,0,4,2.8);
  for (const s of [-1,1]) {
    block(green,s*2.35,5,0,5.85,.45,7.6).rotation.z=-s*.56;
    block(trim,s,1.45,-3,.18,2.9,.4);
    // Each facade has an open, cross-framed picture window.
    for (const side of [false,true]) {
      const frame = new THREE.Group();
      frame.position.set(side?s*4:s*2.5,0,side?0:-3);
      if(side) frame.rotation.y=Math.PI/2;
      room.add(frame);
      const width=side?6:3;
      wall(frame.position.x,frame.position.z,side?0:width,side?width:0);
      box(frame,oak,0,-.5,0,width,3,.24);
      box(frame,oak,0,3.5,0,width,1,.24);
      for(const edge of [-1,1]) {
        box(frame,oak,edge*(width+2)/4,2,0,(width-2)/2,2,.24);
        box(frame,trim,0,2+edge,0,2.3,.14,.42);
      }
      box(frame,trim,0,2,0,.09,2,.16);
      box(frame,trim,0,2,0,2,.09,.16);
    }
    for(let i=0;i<5;i++) block(oak,0,4.2+i*.45,s*3,8-i*1.6,.46,.25);
    block(trim,0,3.93,s*1.55,8,.24,.22);
  }
  block(0x743434,2,.05,.95,3.35,.025,1.85);
  block(cream,2,.067,.95,3.12,.012,1.62);
  block(0xb64336,2,.078,.95,2.97,.012,1.48);
  for(const dx of [-1,0,1]) block(cream,2+dx,.09,.95,.45,.01,.45).rotation.y=Math.PI/4;
  block(green,2,.47,-1.23,2.7,.88,.26);
  block(green,2,.25,-.78,2.7,.42,.8);
  wall(2,-.9,2.45,.75,.9);
  for(const s of [-1,1]) {
    block(0x388377,2+s*.58,.49,-.77,1.13,.14,.78);
    block(green,2+s*1.25,.55,-.77,.23,.37,.9);
    block(0xffae44,2+s*.88,.8,-.98,.49,.5,.18).rotation.z=s*.16;
  }
  // Bookshelf and reading lamp
  block(trim,-2.4,1.2,2.62,2.3,2.4,.48);
  wall(-2.4,2.62,2.15,.42,2.4);
  for(let i=0;i<4;i++) {
    block(oak,-2.4,.16+i*.55,2.33,2.3,.09,.22);
    for(let j=0;j<9;j++) {
      const h=.29+.06*((i+j)%3);
      block([green,cream,0xbb453a,0xc98529][(j+i)%4],-3.32+j*.23,.21+i*.55+h/2,2.31,.2,h,.21);
    }
  }
  block(trim,-2.4,2.64,2.5,.1,.54,.1);
  block(0xffbd45,-2.4,2.99,2.5,.67,.47,.67);
  const lamp=new THREE.PointLight(0xffbd74,8,8);
  lamp.position.set(-2.4,2.8,1.91);
  room.add(lamp);
  block(0x70483b,2,3.65,2.67,1.25,7.3,.88);
  block(0x241916,2,.88,2.27,2,1.65,.21);
  wall(2,2.54,2.25,.91);
  for(const s of [-1,1]) for(let i=0;i<5;i++)
    block(i%2?0x946454:0x805047,2+s,.2+i*.32,2.41,.4,.31,1);
  block(trim,2,1.75,2.35,2.65,.21,1.2);
  block(0x67534a,2,.15,2.32,2.42,.24,1.28);
  block(trim,2,.38,2,1.46,.24,.26);
  const flames=Array.from({length:7},(_,i)=>block(0xffbd45,1.4+i*.2,.65,1.99,.18,1,.22));
  const glow=new THREE.PointLight(0xff8938,0,9);
  glow.position.set(2,1.13,1.51);
  room.add(glow);
  function update(t) {
    glow.intensity=settings.fire ? 18+2*Math.sin(t*14)+Math.sin(t*23) : 0;
    flames.forEach((f,i)=>{
      f.visible=settings.fire;
      f.scale.y=.74-.12*Math.abs(i-3)+.15*Math.sin(t*9+i*2);
      f.position.y=.48+f.scale.y/2;
    });
  }
  function action(p,net) {
    if(p.sitting) return {label:'Stand up',run(){
      p.sitting=false;
      p.pos.z=z+.25;
    }};
    if(!p.onGround || !sheltered(p.pos.x,p.pos.y,p.pos.z)) return;
    const dx=p.pos.x-x, dz=p.pos.z-z;
    if(Math.hypot(dx-2,dz-2)<1.43) return {
      label:settings.fire?'Put out the fire':'Light the fireplace',
      run:()=>net.changeWorld('fire',!settings.fire)
    };
    const seats=[1.42,2.58].sort((a,b)=>Math.abs(a-dx)-Math.abs(b-dx));
    const seat=seats.find(s=>Math.hypot(dx-s,dz+.7)<1.8 &&
      ![...net.peers.values()].some(({snap})=>snap?.sitting && Math.abs(snap.pos[0]-x-s)<.5));
    if(seat) return {label:'Sit by the fire',run(){
      p.sitting=true;
      p.vel.set(0,0,0);
      p.pos.set(x+seat,y,z-.72);
      p.moving=false;
      p.facing=Math.PI;
      p.yaw=Math.PI+(seat < 2 ? .53 : -.53);
      p.pitch=-.47;
    }};
  }
  return {update,action};
}
