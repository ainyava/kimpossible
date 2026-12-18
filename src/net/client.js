// WebSocket client. Owns remote-player avatars (create/update/remove), sends a throttled
// state outbox, and forwards coaster/interact events to main for authoritative handling.
// Falls back gracefully to single-player if the relay is unreachable.
import { settings, setWorldOption, syncClock } from '../world/settings.js';
import { state } from '../state.js';
import { CONFIG, pickColor } from '../config.js';
import { MSG, encode, decode, makeProfile } from './protocol.js';
import { createAvatar } from '../player/avatar.js';

export function createNetClient(scene, { onRace, onCar, seated, onCoaster, onInteract, onPeersChanged, onToast } = {}) {
  const peers = state.net.peers;
  let ws = null;
  const profile = { ...makeProfile(), color: '#7cf0c0' };
  profile.color = pickColor(profile.name);
  let outboxAcc = 0;
  let reconnectT = null;

  function resolveUrl() {
    const q = new URLSearchParams(location.search).get('server');
    if (q) return q;
    const h = location.hostname;
    if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0') return `ws://${location.hostname}:8080`;
    return `wss://${location.host}`; // expects a reverse-proxied relay; falls back otherwise
  }

  function connect() {
    try { ws = new WebSocket(resolveUrl()); }
    catch (e) { scheduleReconnect(); return; }
    ws.onopen = () => {
      state.net.relayUp = true;
      send({ type: MSG.PROFILE, world: settings, name: profile.name, color: profile.color, gender: profile.gender });
    };
    ws.onmessage = (ev) => {
      const m = decode(typeof ev.data === 'string' ? ev.data : '');
      if (m) handle(m);
    };
    ws.onclose = () => {
      syncClock(null);
      const was = state.net.connected;
      state.net.relayUp = false; state.net.connected = false;
      if (was) onCar({ seats: [] });
      cleanupPeers();
      onInteract(null, { riders: [] });
      if (was) onPeersChanged?.();
      scheduleReconnect();
    };
    ws.onerror = () => { try { ws.close(); } catch {} };
  }

  function scheduleReconnect() {
    if (reconnectT) return;
    reconnectT = setTimeout(() => { reconnectT = null; connect(); }, CONFIG.net.reconnectMs);
  }

  function send(obj) { if (ws && ws.readyState === WebSocket.OPEN) ws.send(encode(obj)); }

  function handle(m) {
    switch (m.type) {
      case "race": onRace(m); break;
      case 'car': onCar(m); break;
      case MSG.WORLD:
        setWorldOption(m.key, m.value);
        break;
      case MSG.HELLO:
        syncClock(m.serverTime);
        state.net.id = m.id;
        if (seated('solo')) onCar({ seats: [] });
        state.net.connected = true;
        if (state.coaster.boarded) send({ type: MSG.INTERACT, action: 'claim' });
        for (const p of (m.peers || [])) ensurePeer(p.id, p.name, p.color, p.gender);
        onPeersChanged?.();
        break;
      case MSG.JOIN:
        ensurePeer(m.id, m.name, m.color, m.gender);
        onPeersChanged?.();
        if (m.name) onToast?.(`${m.name} joined the forest`);
        break;
      case MSG.LEAVE:
        if (state.coaster.driverId === m.id) state.coaster.driverId = null;
        removePeer(m.id);
        onPeersChanged?.();
        break;
      case MSG.STATE: {
        ensurePeer(m.from, m.name, m.color, m.gender);
        const p = peers.get(m.from);
        p.snap = { activities: m.activities, pos: m.pos, yaw: m.yaw, moving: m.moving,
          sprinting: m.sprinting, climbing: m.climbing, emote: m.emote, sitting: m.sitting,
          rocket: m.rocket, onGround: m.onGround, boarded: m.boarded, recv: performance.now() };
        break;
      }
      case MSG.COASTER: onCoaster?.(m.from, { t: m.t, speed: m.speed }); break;
      case MSG.INTERACT: onInteract?.(m.from, m); break;
    }
  }

  function ensurePeer(id, name, color, gender) {
    if (id == null || id === state.net.id || peers.has(id)) return;
    const avatar = createAvatar({ gender, name: name || 'Player', color: color || '#ffffff' });
    scene.add(avatar.group);
    peers.set(id, { snap: null, avatar, profile: { gender, name: name || 'Player', color: color || '#fff' } });
  }
  function removePeer(id) {
    const p = peers.get(id);
    if (!p) return;
    p.avatar.group.removeFromParent();
    peers.delete(id);
  }
  function cleanupPeers() { for (const id of [...peers.keys()]) removePeer(id); }

  function update(dt) {
    outboxAcc += dt;
    const interval = 1 / CONFIG.net.outboxHz;
    if (state.net.connected && outboxAcc >= interval) {
      outboxAcc = 0;
      const P = state.player;
      send({
        type: MSG.STATE,
        activities: state.activities,
        pos: [+P.pos.x.toFixed(2), +P.pos.y.toFixed(2), +P.pos.z.toFixed(2)],
        yaw: +P.facing.toFixed(3),
        sprinting: P.sprinting, climbing: P.climbing, emote: P.emote, sitting: P.sitting,
        moving: P.moving, rocket: P.rocket, onGround: P.onGround,
        boarded: state.coaster.boarded,
        name: profile.name,
        color: profile.color,
      });
    }
    for (const [id,p] of peers) {
      if (seated(id)) continue;
      if (p.avatar.group.parent !== scene) {
        scene.attach(p.avatar.group);
        p.avatar.group.scale.setScalar(1);
      }
      if (p.snap) {
        p.avatar.update(p.snap, dt);
        p.avatar.group.visible = true;
      }
    }
  }

  return {
    connect, update, send,
    changeWorld(key, value) {
      setWorldOption(key, value);
      send({ type: MSG.WORLD, key, value });
    },
    sendCoaster: (t, speed) => send({ type: MSG.COASTER, t: +t.toFixed(4), speed: +speed.toFixed(2) }),
    sendInteract: (obj) => send({ type: MSG.INTERACT, ...obj }),
    profile,
    get peers() { return peers; },
  };
}
