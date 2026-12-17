// Tiny wire protocol. Messages are JSON. The relay forwards most messages between peers;
// the relay also maintains shared world settings.
export const MSG = {
  HELLO: 'hello',
  WORLD: 'world',
  PROFILE: 'profile',
  JOIN: 'join',
  LEAVE: 'leave',
  STATE: 'state',
  COASTER: 'coaster',
  INTERACT: 'interact',
};

export const encode = (o) => JSON.stringify(o);
export const decode = (s) => {
  try { return JSON.parse(s); } catch { return null; }
};

export function makeProfile() {
  const adj = ['Swift', 'Brave', 'Jolly', 'Quiet', 'Wild', 'Lucky', 'Bright', 'Merry', 'Curious'];
  const animal = ['Fox', 'Otter', 'Hawk', 'Wolf', 'Bear', 'Deer', 'Owl', 'Heron', 'Lynx'];
  const r = () => (Math.random() * 1000) | 0;
  return {
    name: `${adj[r() % adj.length]} ${animal[r() % animal.length]} ${r() % 90 + 10}`,
    // color assigned in main via pickColor so it's stable per session
  };
}
