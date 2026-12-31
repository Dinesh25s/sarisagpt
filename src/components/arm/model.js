export const home = [0, -25, 85];
export const limits = [
  [-180, 180],
  [-70, 70],
  [-125, 125],
];
export const rad = (d) => (d * Math.PI) / 180;
export function tip(angles) {
  const [yaw, a, b] = angles;
  const r = 320 * Math.sin(rad(a)) + 280 * Math.sin(rad(a + b));
  return [
    r * Math.cos(rad(yaw)),
    r * Math.sin(rad(yaw)),
    160 + 320 * Math.cos(rad(a)) + 280 * Math.cos(rad(a + b)),
  ];
}
export function inverse(target) {
  const [x, y, z] = target;
  const r = Math.hypot(x, y),
    h = z - 160,
    c = (r * r + h * h - 320 ** 2 - 280 ** 2) / (2 * 320 * 280);
  if (Math.abs(c) > 1 + 1e-9) return;
  for (let sign of [1, -1])
    for (let dir of [1, -1]) {
      const b = sign * Math.acos(Math.max(-1, Math.min(1, c)));
      const q = [
        Math.atan2(dir * y, dir * x),
        Math.atan2(dir * r, h) -
          Math.atan2(280 * Math.sin(b), 320 + 280 * Math.cos(b)),
        b,
      ].map((t) => (t * 180) / Math.PI);
      if (q.every((v, i) => v >= limits[i][0] && v <= limits[i][1])) return q;
    }
}
