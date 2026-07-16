// Minimal WebSocket relay for 2+ players. Stateless snapshot relay: assigns ids, tracks
// profiles, and forwards state/coaster/interact messages to everyone else in the room.
// Run with: npm run server  (listens on PORT or 8080, binds 0.0.0.0 for LAN play).
import { WebSocketServer } from 'ws';

const PORT = process.env.PORT ? Number(process.env.PORT) : 8080;
const HOST = '0.0.0.0';

const wss = new WebSocketServer({ host: HOST, port: PORT }, () => {
  console.log(`[relay] listening on ws://${HOST}:${PORT}`);
});

/** @type {Map<WebSocket, {id:number, name:string, color:string}>} */
const clients = new Map();
let nextId = 1;

wss.on('connection', (ws) => {
  const id = nextId++;
  clients.set(ws, { id, name: `Player${id}`, color: '#7cf0c0' });

  // Tell this client who they are and who's already here.
  const peers = [...clients.values()].filter((c) => c.id !== id).map((c) => ({ id: c.id, name: c.name, color: c.color }));
  send(ws, { type: 'hello', id, serverTime: Date.now(), peers });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    const me = clients.get(ws);
    if (!me) return;

    if (msg.type === 'profile') {
      if (msg.name) me.name = String(msg.name).slice(0, 24);
      if (msg.color) me.color = String(msg.color);
      // announce join to others
      broadcast(ws, { type: 'join', id: me.id, name: me.name, color: me.color });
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
