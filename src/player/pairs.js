import { Vector3 } from 'three';
import { worldNow } from '../world/settings.js';
import { state } from '../state.js';

const keys = { hug: '5', kiss: '6' };
const timeout = 8000;

export function createPairs(toy, vehicles, hud, canEmote) {
  const { player, net } = state;
  const target = new Vector3();
  let message, dismiss;

  function distance(id, snap) {
    if (!snap?.onGround || snap.moving || snap.climbing || snap.sitting || snap.boarded ||
        vehicles.seated(id) || performance.now() - snap.recv > 2000 ||
        Math.abs(player.pos.y - snap.pos[1]) > .4) return Infinity;
    return player.pos.distanceTo(target.fromArray(snap.pos));
  }

  function invite(name) {
    if (player.emote?.target) return;
    let nearest = Infinity, partner;
    for (const [id, peer] of net.peers) {
      const d = distance(id, peer.snap);
      if (d > 2.5) continue;
      const offer = peer.snap.emote;
      if (offer?.target === net.id && offer.name === name && !offer.joined && worldNow() - offer.at < timeout) {
        partner = id;
        break;
      }
      if (d < nearest && !offer?.target) {
        nearest = d;
        partner = id;
      }
    }
    if (partner == null) return hud.toast('Stand close to an available friend on foot.');
    player.emote = { name, target: partner, at: worldNow(), duration: 12, time: 0 };
  }

  function update() {
    const now = worldNow();
    toy.pair = null;
    const local = player.emote;
    if (local?.target) {
      const snap = net.peers.get(local.target)?.snap;
      if (!canEmote() || distance(local.target, snap) > 2.5 ||
          (local.joined ? snap.emote?.at !== local.joined : now - local.at >= timeout))
        player.emote = null;
    }
    let notice;
    if (player.emote?.target && !local.joined) {
      notice = `Waiting for ${net.peers.get(local.target).profile.name} to join the ${local.name}…`;
    }
    for (const [id, peer] of net.peers) {
      peer.avatar.pair = null;
      const snap = peer.snap, offer = snap?.emote;
      if (!offer?.target || !Object.hasOwn(keys, offer.name) || !Number.isFinite(offer.at)) continue;
      const mine = offer.target === net.id;
      const other = mine ? player : net.peers.get(offer.target)?.snap;
      const reply = other?.emote;
      if (mine && (!canEmote() || distance(id, snap) > 2.5)) continue;
      if (reply?.target !== id || reply.name !== offer.name) {
        if (mine && !reply?.target && !offer.joined && now - offer.at < timeout && !notice) {
          notice = `${peer.profile.name} offers a ${offer.name}. Press ${keys[offer.name]} to join.`;
        }
        continue;
      }
      if (Math.abs(reply.at - offer.at) >= timeout || !Number.isFinite(reply.at)) continue;
      const time = (now - Math.max(reply.at, offer.at)) / 1000;
      if (mine) {
        notice = undefined;
        reply.joined = offer.at;
        if (time >= 3) player.emote = null;
      }
      if (time < 0 || time >= 3) continue;
      const a = new Vector3().fromArray(snap.pos);
      const b = mine ? player.pos : new Vector3().fromArray(other.pos);
      if (a.distanceTo(b) > 2.5) continue;
      // Use a stable axis even when both friends are still at the identical spawn point.
      const yaw = Math.hypot(a.x-b.x, a.z-b.z) < .05 ? (id < offer.target ? Math.PI/2 : -Math.PI/2)
        : Math.atan2(a.x-b.x, a.z-b.z);
      const center = a.lerp(b, .5);
      peer.avatar.pair = { center, yaw, time, name: offer.name, first: id < offer.target };
      if (mine) toy.pair = { center, yaw: yaw + Math.PI, time, name: offer.name, first: id > offer.target };
    }
    if (message !== notice) {
      dismiss?.();
      message = notice;
      dismiss = notice && hud.toast(notice, timeout);
    }
  }
  return { invite, update };
}
