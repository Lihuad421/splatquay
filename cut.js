import { N, camera, clamp, check } from './space.js';
import { projectSplats } from './raster.js';
import { sample } from './motion.js';

export function groups(cloud, ids = [3]) {
  const include = new Set(ids);
  return Uint8Array.from({ length: cloud.n }, (_, i) => +include.has(cloud.p[i * N + 13]));
}
export function numbers(cloud, cut) {
  const bins = cloud.counts.map(() => 0);
  let total = 0;
  for (let i = 0; i < cloud.n; i++)
    if (cut[i]) {
      bins[cloud.p[i * N + 13]]++;
      total++;
    }
  return { bins, total };
}

export function bindProjection(cloud, pose, time, width, height) {
  const cam = camera(pose, width, height);
  return { width, height, radius: pose.radius, v: projectSplats(cloud, sample(cloud, time), cam).splats };
}

// Union of visible 3-sigma boxes in a fixed reference frame.
// The result remains fixed in normalized screen coordinates.
export function bounds({ width: w, height: h, v }, cut, padding = 0) {
  let l = w,
    t = h,
    r = 0,
    b = 0;
  for (let i = 0, j = 0; i < cut.length; i++, j += 9) {
    if (!cut[i] || !v[j + 8]) continue;
    l = Math.min(l, v[j] + 0.5 - v[j + 5]);
    t = Math.min(t, v[j + 1] + 0.5 - v[j + 6]);
    r = Math.max(r, v[j] + 0.5 + v[j + 5]);
    b = Math.max(b, v[j + 1] + 0.5 + v[j + 6]);
  }
  if (l >= r || t >= b) return null;
  return [
    clamp((l - padding) / w),
    clamp((t - padding) / h),
    clamp((r + padding) / w),
    clamp((b + padding) / h),
  ];
}
export function reference(cloud, mask, pose, time) {
  return bounds(bindProjection(cloud, pose, time, 640, 360), mask, 8);
}
export function boxPixels(rect, w, h) {
  return rect
    ? [Math.floor(w * rect[0]), Math.floor(h * rect[1]), Math.ceil(w * rect[2]), Math.ceil(h * rect[3])]
    : [0, 0, 0, 0];
}
export function block(pic, rect) {
  const { width: w, height: h, pixels } = pic;
  const [l, t, r, b] = boxPixels(rect, w, h);
  for (let y = t; y < b; y++)
    for (let x = l, j = (y * w + l) * 4; x < r; x++, j += 4) {
      const edge = x === l || x === r - 1 || y === t || y === b - 1;
      const hatch = (x + y) % 14 < 6;
      pixels[j] = edge ? 255 : hatch ? 56 : 43;
      pixels[j + 1] = edge ? 187 : hatch ? 44 : 35;
      pixels[j + 2] = edge ? 108 : hatch ? 62 : 49;
      pixels[j + 3] = 255;
    }
  return pic;
}

// Use centers for selection, never infer object membership from background
// colors. One conservative distance band per dab unless through is on.
export function dab(view, mask, x, y, size, { through = false, erase = false, band = 0.045 } = {}) {
  const { v, radius } = view;
  check(v.length === mask.length * 9, '投影与选区不一致');
  const limit = size * size;
  let nearest = Infinity,
    hits = 0;
  const indices = [];
  for (let i = 0, k = 0; i < mask.length; i++, k += 9) {
    if (!v[k + 8]) continue;
    const dx = v[k] - x + 0.5,
      dy = v[k + 1] - y + 0.5;
    if (dx * dx + dy * dy > limit) continue;
    indices.push(i);
    if (v[k + 7] > 0.12) nearest = Math.min(nearest, v[k + 8]);
  }
  for (const i of indices) {
    if (!through && v[9 * i + 8] > nearest + band * radius) continue;
    if (!!mask[i] === erase) {
      mask[i] = +!erase;
      hits++;
    }
  }
  return hits;
}

export class Stack {
  constructor(mask, limit = 32) {
    this.mask = mask;
    this.past = [];
    this.future = [];
    this.limit = limit;
  }
  set(next) {
    check(next.length === this.mask.length, '选区长度不同');
    if (next.every((x, i) => x === this.mask[i])) return false;
    this.past.push(this.mask);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
    this.mask = next;
    return true;
  }
  step(undo = true) {
    const from = undo ? this.past : this.future,
      to = undo ? this.future : this.past;
    if (!from.length) return false;
    to.push(this.mask);
    this.mask = from.pop();
    return true;
  }
}
