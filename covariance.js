// Rotations are right-handed, quaternions are scalar-first. The six entries
// of C are stored as xx, yy, zz, xy, xz, yz. C = R diag(s^2) R^T.
export function fromAxes([s, t, u], [a, b, c, d]) {
  const len = Math.hypot(a, b, c, d);
  if (!Number.isFinite(len) || len < 1e-12) throw Error('旋转四元数无效');
  a /= len;
  b /= len;
  c /= len;
  d /= len;
  const x = (1 - 2 * (c * c + d * d)) * s,
    y = (2 * b * c - 2 * a * d) * t,
    z = (2 * b * d + 2 * a * c) * u;
  const p = (2 * b * c + 2 * a * d) * s,
    q = (1 - 2 * (b * b + d * d)) * t,
    r = (2 * c * d - 2 * a * b) * u;
  const i = (2 * b * d - 2 * a * c) * s,
    j = (2 * c * d + 2 * a * b) * t,
    k = (1 - 2 * (b * b + c * c)) * u;
  return [
    x * x + y * y + z * z,
    p * p + q * q + r * r,
    i * i + j * j + k * k,
    x * p + y * q + z * r,
    x * i + y * j + z * k,
    p * i + q * j + r * k,
  ];
}

function quaternion(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  let w, x, y, z;
  if (a + e + i > 0) {
    w = Math.sqrt(1 + a + e + i) / 2;
    x = (h - f) / (4 * w);
    y = (c - g) / (4 * w);
    z = (d - b) / (4 * w);
  } else if (a > e && a > i) {
    x = Math.sqrt(1 + a - e - i) / 2;
    w = (h - f) / (4 * x);
    y = (b + d) / (4 * x);
    z = (c + g) / (4 * x);
  } else if (e > i) {
    y = Math.sqrt(1 + e - a - i) / 2;
    w = (c - g) / (4 * y);
    x = (b + d) / (4 * y);
    z = (f + h) / (4 * y);
  } else {
    z = Math.sqrt(1 + i - a - e) / 2;
    w = (d - b) / (4 * z);
    x = (c + g) / (4 * z);
    y = (f + h) / (4 * z);
  }
  const k = Math.hypot(w, x, y, z) * (w < 0 ? -1 : 1);
  return [w / k, x / k, y / k, z / k];
}

// Symmetric Jacobi sweeps, never sorting the eigenvectors (every step
// preserves det=+1 even when two eigenvalues coincide).
const pairs = [
  [0, 1],
  [1, 2],
  [0, 2],
];
export function toAxes(row, i = 0) {
  const a = row[i],
    b = row[i + 1],
    c = row[i + 2],
    d = row[i + 3],
    e = row[i + 4],
    f = row[i + 5];
  const m = [a, d, e, d, b, f, e, f, c];
  const v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let k = 0; k < 7; k++) {
    let done = true;
    for (const [p, q] of pairs) {
      const g = m[3 * p + q];
      if (Math.abs(g) < 1e-14 * Math.max(1e-24, Math.abs(m[4 * p]), Math.abs(m[4 * q]))) continue;
      done = false;
      const t = (m[4 * q] - m[4 * p]) / (2 * g);
      const u = (t >= 0 ? 1 : -1) / (Math.abs(t) + Math.sqrt(1 + t * t));
      const x = 1 / Math.sqrt(1 + u * u),
        y = u * x;
      m[p * 4] -= u * g;
      m[q * 4] += u * g;
      m[p * 3 + q] = m[q * 3 + p] = 0;
      const j = 3 - p - q,
        h = m[j * 3 + p],
        l = m[j * 3 + q];
      m[j * 3 + p] = m[p * 3 + j] = h * x - l * y;
      m[j * 3 + q] = m[q * 3 + j] = h * y + l * x;
      for (let r = 0; r < 9; r += 3) {
        const vp = v[r + p],
          vq = v[r + q];
        v[r + p] = vp * x - vq * y;
        v[r + q] = vp * y + vq * x;
      }
    }
    if (done) break;
  }
  return { scale: [m[0], m[4], m[8]].map((v) => Math.sqrt(Math.max(1e-20, v))), rot: quaternion(v) };
}
