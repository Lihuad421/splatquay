// Packed xyz + symmetric covariance (xx yy zz xy xz yz) + sRGB + alpha +
// semantic layer, driver, driver parameter and halo energy. Stable row ids.
export const N = 17,
  TAU = Math.PI * 2,
  MAX_POINTS = 300000;
export const { sin, cos, sqrt, pow, abs, floor, min, max } = Math;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
export const seq = (n, fn = (i) => i) => Array.from({ length: n }, (_, i) => fn(i));
export function check(ok, msg) {
  if (!ok) throw new Error(msg);
}
export const vector = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));
export function color(n) {
  return Array.isArray(n) ? n : [n >> 16, (n >> 8) & 255, n & 255];
}
export const mix = (a, b, t) => vector(color(a), color(b), clamp(t));
export const times = (a, k) => color(a).map((v) => clamp(v * k, 0, 255));
export const length = (v) => Math.hypot(...v);
export const norm = (v) => {
  const d = length(v) || 1;
  return v.map((k) => k / d);
};
export const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];
export const dot = ([a, b, c], [x, y, z]) => a * x + b * y + c * z;
export const minus = (a, b) => a.map((x, i) => x - b[i]);
export const add = (a, b, r = 1) => a.map((x, i) => x + r * b[i]);
export function seed(n) {
  let s = n >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
export const layers = [
  '城区',
  '发光鲸',
  '灯塔',
  '传信灯',
  '浮印',
  '游灯',
  '星屑',
  '花树',
  '试看片',
  '导入场景',
];
export function buildCloud(name = '浮鲸夜航') {
  const p = new Float32Array(MAX_POINTS * N);
  let n = 0,
    group = 0,
    driver = 0,
    aux = 0;
  const counts = seq(layers.length, () => 0);
  function tag(g, d = 0, t = 0) {
    group = g;
    driver = d;
    aux = t;
  }
  function put(pt, shade, r, alpha = 0.99, light = 0, axis = null, stretch = 1, t = aux) {
    if (n >= MAX_POINTS) throw Error('场景点数达到上限');
    const i = n * N,
      next = r * r;
    p[i] = pt[0];
    p[i + 1] = pt[1];
    p[i + 2] = pt[2];
    if (axis) {
      const [x, y, z] = norm(axis),
        e = next * (stretch * stretch - 1);
      p[i + 3] = next + x * x * e;
      p[i + 4] = next + y * y * e;
      p[i + 5] = next + z * z * e;
      p[i + 6] = x * y * e;
      p[i + 7] = x * z * e;
      p[i + 8] = y * z * e;
    } else p[i + 3] = p[i + 4] = p[i + 5] = next;
    const rgb = color(shade);
    p[i + 9] = rgb[0];
    p[i + 10] = rgb[1];
    p[i + 11] = rgb[2];
    p[i + 12] = alpha;
    p[i + 13] = group;
    p[i + 14] = driver;
    p[i + 15] = t;
    p[i + 16] = light;
    n++;
    counts[group]++;
  }
  function beam(a, b, shade, r, strength = 0, alpha = 0.97, quality = 1, t = aux) {
    const dir = minus(b, a),
      l = length(dir),
      pieces = max(1, Math.ceil((l * quality) / max(0.14, r * 5.3)));
    for (let i = 0; i < pieces; i++) {
      const v = (i + 0.5) / pieces;
      put(vector(a, b, v), shade, r, alpha, strength, dir, max(1, (l / (pieces * r)) * 0.62), t);
    }
  }
  function bend(n, fn, shade, r, light = 0, alpha = 0.99) {
    let a = fn(0);
    for (let j = 1; j <= n; j++) {
      const b = fn(j / n);
      beam(a, b, shade, r, light, alpha, 0.6);
      a = b;
    }
  }
  function finish() {
    return { p: p.slice(0, n * N), name, n, counts, local: false };
  }
  return { tag, put, beam, bend, finish };
}
// Pose yaw/pitch in degrees. Positive depth points into the scene.
export function camera(pose, width, height) {
  const { yaw, pitch, target, radius, fov } = pose;
  const a = (yaw * TAU) / 360,
    b = (pitch * TAU) / 360;
  const right = [cos(a), 0, -sin(a)],
    up = [-sin(a) * sin(b), cos(b), -cos(a) * sin(b)];
  const forward = [-sin(a) * cos(b), -sin(b), -cos(a) * cos(b)];
  const eye = add(target, forward, -radius);
  const f = (min(height, width / 1.53) * 0.5) / Math.tan((fov * TAU) / 720);
  return { right, up, eye, forward, width, height, f, radius, near: radius * 0.012 };
}
export const hero = { yaw: 0, pitch: 3, target: [0, 5.45, 0], radius: 28.5, fov: 38 };
export const shots = [
  { name: '鲸港全景', ...hero },
  { name: '灯桥仰望', yaw: -24, pitch: -4, target: [-0.55, 5.65, 0], radius: 23.5, fov: 40 },
  { name: '花塔侧影', yaw: 29, pitch: 6, target: [1.3, 5.4, 0], radius: 27.5, fov: 38 },
  { name: '云端俯瞰', yaw: 13, pitch: 28, target: [0, 3.9, 0], radius: 29, fov: 39 },
  { name: '鲸吻特写', yaw: -35, pitch: 2, target: [-4, 7.5, 1.7], radius: 16, fov: 36 },
  { name: '回港逆光', yaw: 162, pitch: 21, target: [0, 6, 0], radius: 25, fov: 47 },
];
export function project(v, cam) {
  const p = minus(v, cam.eye);
  const z = dot(p, cam.forward);
  return [
    cam.width * 0.5 + (cam.f * dot(p, cam.right)) / z,
    cam.height * 0.5 - (cam.f * dot(p, cam.up)) / z,
    z,
  ];
}
export function orbit(t, base = hero) {
  const k = t * TAU;
  return {
    ...base,
    yaw: base.yaw + sin(k) * 27,
    pitch: base.pitch + (1 - cos(k)) * 5,
    radius: base.radius * (1 - 0.085 * (1 - cos(k))),
  };
}
