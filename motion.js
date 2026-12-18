import { N, sin, cos, TAU } from './space.js';
// The procedural scene loops in 12 seconds. Displacements advect centers;
// covariances remain in world axes. No model or network is involved here.
export function sample(cloud, time, target = new Float32Array(cloud.n * 3)) {
  const { p, n } = cloud,
    k = time * TAU;
  const drift = sin(k) * 0.64,
    rise = 0.31 * sin(k * 2);
  for (let i = 0, j = 0; i < n * N; i += N, j += 3) {
    let x = p[i],
      y = p[i + 1],
      z = p[i + 2];
    const type = p[i + 14],
      u = p[i + 15];
    if (type === 1 || type === 2) {
      const wave = k * 2 - 4.6 * u;
      const bend = u * u * u;
      x += drift - 0.35 * bend * (1 - cos(wave));
      z += 1.18 * bend * sin(k - 5 * u) + 0.35 * sin(k);
      y += rise + (0.08 + 1.19 * bend) * sin(wave) + 0.15 * sin(k + 3 * u);
      if (type === 2) {
        const pressure = Math.max(0, 6.1 - y);
        z += pressure * 0.113 * sin(k * 2 - 0.1);
        y += 0.095 * pressure * cos(k * 2);
      }
    } else if (type === 3) {
      x += 1.7 * sin(k);
      y += 0.48 * sin(k * 2);
      z += 1.15 * (1 - cos(k));
    } else if (type === 4) {
      x += 0.26 * sin(k + u);
      y += 0.48 * sin(k + u) + 0.1 * cos(k * 2 + u);
      z += 0.24 * cos(k + u);
    } else if (type === 5) {
      x += 0.33 * sin(k + 5 * u);
      y += 0.24 * sin(k * 2 + u);
      z += 0.39 * cos(k + u);
    } else if (type === 6) {
      x += 1.55 * sin(k + u);
      z += 0.31 * sin(k * 2 + u);
      y += 0.055 * cos(3 * k + u);
    }
    target[j] = x;
    target[j + 1] = y;
    target[j + 2] = z;
  }
  return target;
}
