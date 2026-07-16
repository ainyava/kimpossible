// Validates the relay end-to-end with two plain WS clients (no browser needed):
// both should receive each other's join + state messages.
import WebSocket from 'ws';

const URL = process.env.URL || 'ws://localhost:8080';
const waitOpen = (ws) => new Promise((r) => ws.on('open', r));

const a = new WebSocket(URL);
const b = new WebSocket(URL);
const recv = { a: [], b: [] };
a.on('message', (d) => recv.a.push(JSON.parse(d.toString())));
b.on('message', (d) => recv.b.push(JSON.parse(d.toString())));

await waitOpen(a);
await waitOpen(b);
a.send(JSON.stringify({ type: 'profile', name: 'Alice', color: '#f00' }));
b.send(JSON.stringify({ type: 'profile', name: 'Bob', color: '#0f0' }));
await new Promise((r) => setTimeout(r, 200));

a.send(JSON.stringify({ type: 'state', pos: [1, 1, 1], yaw: 0.1, moving: true, boarded: false }));
b.send(JSON.stringify({ type: 'state', pos: [2, 2, 2], yaw: 0.2, moving: false, boarded: false }));
await new Promise((r) => setTimeout(r, 300));

const aGotB = recv.a.some((m) => m.type === 'state');
const bGotA = recv.b.some((m) => m.type === 'state');
const aSawBob = recv.a.some((m) => m.type === 'join' && m.name === 'Bob');
const bHelloPeers = recv.b.some((m) => m.type === 'hello' && m.peers.length >= 1);

console.log(JSON.stringify({ aGotBstate: aGotB, bGotAstate: bGotA, aSawBobJoin: aSawBob, bHelloHadPeers: bHelloPeers }, null, 2));
process.exit(aGotB && bGotA && aSawBob ? 0 : 1);
