export const gates = Array.from({ length: 16 }, (_, i) => {
  const angle = i * Math.PI / 8;
  return { x: 12 + 112*Math.sin(angle), z: 202 - 112*Math.cos(angle), angle };
});

export function atGate(x,z,index) {
  const point = gates[index % gates.length];
  return Math.hypot(x-point.x,z-point.z) <= 7;
}
