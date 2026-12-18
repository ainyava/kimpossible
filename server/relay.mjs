// Minimal WebSocket relay for 2+ players. Shared world relay: assigns ids, tracks
// profiles, and forwards state/coaster/interact messages to everyone else in the room.
// Run with: npm run server  (listens on PORT or 8080, binds 0.0.0.0 for LAN play).
import { validOption } from '../src/world/options.js';
import { gates, atGate } from '../src/course.js';
import { WebSocketServer } from 'ws';

const PORT = process.env.PORT ? Number(process.env.PORT) : 8080;
const HOST = '0.0.0.0';

const wss = new WebSocketServer({ host: HOST, port: PORT }, () => {
  console.log(`[relay] listening on ws://${HOST}:${PORT}`);
});

/** @type {Map<WebSocket, {id:number, name:string, color:string, gender?:string}>} */
const clients = new Map();
let world = null;
let nextId = 1;
const cars = [-2.1, 2.1].map((x, carId) => ({
  type: 'car', carId, seats: [], pose: [x, 4, Math.PI, 0],
}));
const racers = new Map();
let countdown;
let racing = false;
function endRace(winner = null) {
  clearTimeout(countdown);
  broadcast(null, { type: 'race', phase: 'end', drivers: [...racers.keys()], winner });
  racers.clear();
  racing = false;
}
function leaveCar(id) {
  const car = cars.find(c => c.seats.includes(id));
  if (!car) return;
  if (racers.has(id)) endRace();
  if (car.seats[0] === id) car.pose[3] = 0;
  car.seats = car.seats.filter(occupant => occupant !== id);
  broadcast(null, car);
}

wss.on('connection', (ws) => {
  const id = nextId++;
  clients.set(ws, { id, name: `Player${id}`, color: '#7cf0c0' });

  // Tell this client who they are and who's already here.
  const peers = [...clients.values()].filter((c) => c.id !== id && c.gender);
  send(ws, { type: 'hello', id, serverTime: Date.now(), peers });

  for (const car of cars) send(ws, car);
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    const me = clients.get(ws);
    if (!me || !msg) return;
    const car = cars.find(c => c.carId === (msg.carId ?? 0));
    if (msg.type === 'seat' && car) {
      if (!msg.enter) leaveCar(id);
      else if (!cars.some(c => c.seats.includes(id)) && car.seats.length < 2) {
        car.seats.push(id);
        broadcast(null, car);
      }
      return;
    }
    if (msg.type === 'car' && car) {
      if (car.seats[0] !== id || !Array.isArray(msg.pose) || msg.pose.length !== 4 ||
          !msg.pose.every(Number.isFinite) || Math.max(...msg.pose.slice(0,2).map(Math.abs)) > 612) return;
      if (racers.has(id)) {
        if (!racing) return;
        const index = racers.get(id);
        if (atGate(msg.pose[0], msg.pose[1], index)) {
          if (index === gates.length) endRace(id);
          else {
            racers.set(id, index+1);
            send(ws, { type:'race', phase:'gate', drivers:[id], index:index+1 });
          }
        }
      }
      car.pose = msg.pose;
      broadcast(ws, car);
      return;
    }
    if (msg.type === 'race') {
      if (msg.action === 'cancel' && racers.has(id)) endRace();
      if (msg.action === 'ready' && !racers.has(id) && cars.some(c => c.seats[0] === id)) {
        const vehicle = cars.find(c => c.seats[0] === id);
        if (!atGate(vehicle.pose[0],vehicle.pose[1],0)) {
          send(ws, { type:'race', phase:'end', drivers:[id] });
          return;
        }
        vehicle.pose = [gates[0].x, gates[0].z + (vehicle.carId ? 2 : -2), -Math.PI/2, 0];
        broadcast(null, { ...vehicle, grid:true });
        racers.set(id,1);
        if (racers.size === 2) {
          broadcast(null, { type:'race', phase:'countdown', drivers:[...racers.keys()] });
          countdown = setTimeout(() => {
            racing = true;
            broadcast(null, { type:'race', phase:'go', drivers:[...racers.keys()] });
          }, 3000);
        }
      }
      return;
    }

    if (msg.type === 'world') {
      if (!world || !me.gender || !validOption(msg.key, msg.value)) return;
      world[msg.key] = msg.value;
      // Include the sender so simultaneous edits resolve in relay order.
      broadcast(null, { type: 'world', key: msg.key, value: msg.value });
      return;
    }

    if (msg.type === 'profile') {
      if (!world) {
        world = { fire: false, season: '', weather: '', hour: null };
        for (const key of Object.keys(world)) {
          if (validOption(key, msg.world?.[key])) world[key] = msg.world[key];
        }
      }
      for (const [key, value] of Object.entries(world)) send(ws, { type: 'world', key, value });
      me.gender = msg.gender === 'boy' ? 'boy' : 'girl';
      if (msg.name) me.name = String(msg.name).slice(0, 24);
      if (msg.color) me.color = String(msg.color);
      // announce join to others
      broadcast(ws, { type: 'join', ...me });
      return;
    }

    // Relay gameplay messages to everyone else, tagged with sender id.
    if (msg.type === 'state' || msg.type === 'coaster' || msg.type === 'interact') {
      broadcast(ws, { ...msg, from: me.id });
    }
  });

  ws.on('close', () => {
    const me = clients.get(ws);
    clients.delete(ws);
    if (!clients.size) world = null;
    leaveCar(id);
    if (me) broadcast(ws, { type: 'leave', id: me.id });
    console.log(`[relay] client ${me?.id} disconnected (${clients.size} online)`);
  });

  ws.on('error', () => { /* swallow; close will follow */ });
  console.log(`[relay] client ${id} connected (${clients.size} online)`);
});

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}

function broadcast(sender, obj) {
  const data = JSON.stringify(obj);
  for (const ws of clients.keys()) {
    if (ws !== sender && ws.readyState === ws.OPEN) ws.send(data);
  }
}

process.on('SIGINT', () => { wss.close(); process.exit(0); });
