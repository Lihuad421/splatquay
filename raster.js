import { N, camera, clamp, hero, max, min, sqrt } from './space.js';
import { sample } from './motion.js';
import { atmosphere, waves } from './air.js';
const F = Float32Array,
  bins = 16384;
const kernel = F.from({ length: 1025 }, (_, i) => Math.exp((-i * 4.5) / 1024));
const table = Uint8ClampedArray.from({ length: 4096 }, (_, i) =>
  i <= 202 ? i : 202 + 53 * (1 - Math.exp((202 - i) / 53))
);

// Project the full 3x3 ellipsoid covariance using a local perspective
// Jacobian. Store inverse 2D covariance scaled to a 3-sigma lookup table.
export function projectSplats(
  cloud,
  world,
  cam,
  { cut = null, mirror = false, method = 'splat', size = 1, waterRow = 0 } = {}
) {
  const { width: w, height: h, eye, right: X, up: Y, forward: Z, f, near, radius } = cam;
  const { p, n } = cloud;
  const head = new Int32Array(bins).fill(-1);
  const next = new Int32Array(n);
  const splats = new F(n * 9);
  const thin = method === 'dots';
  const s = size * size;
  let count = 0,
    area = 0;
  const limit = Math.min(600e6, Math.max(30e6, w * h * 320));
  const xx = X[0],
    xz = X[2],
    yx = Y[0],
    yy = Y[1],
    yz = Y[2],
    zx = Z[0],
    zy = Z[1],
    zz = Z[2];
  for (let i = 0, j = 0, o = 0, idx = 0; idx < n; i += N, j += 3, o += 9, idx++) {
    if (cut?.[idx]) continue;
    const a = world[j] - eye[0],
      b = (mirror ? -world[j + 1] : world[j + 1]) - eye[1],
      c = world[j + 2] - eye[2];
    const d = zx * a + zy * b + zz * c;
    if (d <= near) continue;
    const u = (xx * a + xz * c) / d,
      v = (yx * a + yy * b + yz * c) / d;
    const px = w * 0.5 + u * f - 0.5,
      py = h * 0.5 - v * f - 0.5;
    if (!cloud.local && (px < -0.14 * w || px > 1.14 * w || py < waterRow - 0.19 * h || py > 1.19 * h))
      continue;
    let A = 0.27,
      B = 0.27,
      C = 0,
      alpha = p[i + 12];
    if (!thin) {
      const k = f / d;
      const j0 = (xx - u * zx) * k,
        j1 = -u * zy * k * (mirror ? -1 : 1),
        j2 = (xz - u * zz) * k;
      const j3 = (v * zx - yx) * k,
        j4 = (v * zy - yy) * k * (mirror ? -1 : 1),
        j5 = (v * zz - yz) * k;
      const cx = p[i + 3] * s,
        cy = p[i + 4] * s,
        cz = p[i + 5] * s,
        xy = p[i + 6] * s,
        xz1 = p[i + 7] * s,
        yz1 = p[i + 8] * s;
      const ax = cx * j0 + xy * j1 + xz1 * j2,
        ay = xy * j0 + cy * j1 + yz1 * j2,
        az = xz1 * j0 + yz1 * j1 + cz * j2;
      const bx = cx * j3 + xy * j4 + xz1 * j5,
        by = xy * j3 + cy * j4 + yz1 * j5,
        bz = xz1 * j3 + yz1 * j4 + cz * j5;
      const a0 = ax * j0 + ay * j1 + az * j2,
        b0 = bx * j3 + by * j4 + bz * j5;
      C = ax * j3 + ay * j4 + az * j5;
      const smooth = cloud.local ? 0.1 : 0.126;
      A = smooth + a0;
      B = smooth + b0;
      const scale = min(1, (h * 0.075) ** 2 / max(A, B));
      const atten = sqrt(max(0, a0 * b0 - C * C) / max(1e-12, A * B - C * C));
      alpha *= max(cloud.local ? 0.06 : 0.32, atten);
      A *= scale;
      B *= scale;
      C *= scale;
    } else {
      A = 0.25;
      B = 0.25;
      alpha = 0.92;
    }
    const dx = 3 * sqrt(A),
      dy = 3 * sqrt(B);
    if (px + dx < 0 || px - dx >= w || py + dy < waterRow || py - dy >= h || alpha < 0.004) continue;
    area += (2 * dx + 1) * (2 * dy + 1);
    if (area > limit) throw Error('高斯投影覆盖过密，请拉远镜头或减小点径');
    const inv = 1024 / 9 / max(1e-12, A * B - C * C);
    splats[o] = px;
    splats[o + 1] = py;
    splats[o + 2] = B * inv;
    splats[o + 3] = A * inv;
    splats[o + 4] = -2 * C * inv;
    splats[o + 5] = dx;
    splats[o + 6] = dy;
    splats[o + 7] = alpha;
    splats[o + 8] = d;
    const key = min(bins - 1, ((bins * d) / (d + radius)) | 0);
    next[idx] = head[key];
    head[key] = idx;
    count++;
  }
  return { head, next, splats, count, area };
}
function blend(cloud, cam, work, options, buffer, halo) {
  const { width: w, height: h, radius } = cam;
  const { splats: v, head, next } = work;
  const p = cloud.p;
  const top = options.waterRow ?? 0;
  const depth = options.method === 'depth';
  const show = options.tint;
  const dots = options.method === 'dots';
  for (let key = bins - 1; key >= 0; key--)
    for (let index = head[key]; index >= 0; index = next[index]) {
      const o = index * 9,
        i = index * N;
      const px = v[o],
        py = v[o + 1],
        dx = v[o + 5],
        dy = v[o + 6];
      const bottom = min(h - 1, (py + dy) | 0),
        right = min(w - 1, (px + dx) | 0);
      const l = max(0, Math.ceil(px - dx)),
        t = max(top, Math.ceil(py - dy));
      let R = p[i + 9],
        G = p[i + 10],
        B = p[i + 11];
      const far = v[o + 8] / radius;
      const fog = clamp((far - 1.04) * 0.74, 0, 0.67);
      let emission = p[i + 16] * (1 - fog);
      if (!cloud.local) {
        R += (103 - R) * fog;
        G += (53 - G) * fog;
        B += (163 - B) * fog;
      }
      if (depth) {
        const depthK = clamp((1.75 - far) * 0.72);
        R = depthK * 218;
        G = depthK * 227;
        B = 132 + depthK * 103;
        emission = 0;
      }
      if (dots) emission = 0;
      if (show?.[index]) {
        R = 255;
        G = 42;
        B = 156;
        emission = 0.3;
      }
      const e0 = R * emission,
        e1 = G * emission,
        e2 = B * emission;
      const a = v[o + 2],
        b = v[o + 3],
        c = v[o + 4],
        alpha = v[o + 7];
      for (let y = t; y <= bottom; y++) {
        const sy = y - py,
          part = b * sy * sy,
          d = c * sy;
        for (let x = l, k = (y * w + l) * 3; x <= right; x++, k += 3) {
          const sx = x - px;
          const exponent = (part + (sx * a + d) * sx) | 0;
          if (exponent > 1024 || exponent < 0) continue;
          const opacity = kernel[exponent] * alpha;
          const rest = 1 - opacity;
          buffer[k] = R * opacity + buffer[k] * rest;
          buffer[k + 1] = G * opacity + buffer[k + 1] * rest;
          buffer[k + 2] = B * opacity + buffer[k + 2] * rest;
          halo[k] = e0 * opacity + halo[k] * rest;
          halo[k + 1] = e1 * opacity + halo[k + 1] * rest;
          halo[k + 2] = e2 * opacity + halo[k + 2] * rest;
        }
      }
    }
}
function bloom(src, w, h, scale) {
  const u = Math.ceil(w / scale),
    v = Math.ceil(h / scale);
  const a = new F(u * v * 3),
    b = new F(a.length);
  for (let y = 0, pos = 0; y < h; y++)
    for (let x = 0, k = Math.floor(y / scale) * u * 3; x < w; x++, pos += 3) {
      const z = k + Math.floor(x / scale) * 3;
      a[z] += src[pos];
      a[z + 1] += src[pos + 1];
      a[z + 2] += src[pos + 2];
    }
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < v; y++)
      for (let x = 0, k = y * u * 3; x < u; x++, k += 3) {
        const l = x === 0 ? 0 : -3,
          r = x === u - 1 ? 0 : 3;
        for (let j = 0; j < 3; j++) b[k + j] = (a[k + j + l] + 2 * a[k + j] + a[k + j + r]) * 0.25;
      }
    for (let y = 0; y < v; y++) {
      const t = y === 0 ? 0 : -u * 3,
        d = y === v - 1 ? 0 : u * 3;
      for (let i = y * u * 3; i < (y + 1) * u * 3; i++) a[i] = (b[i + t] + 2 * b[i] + b[i + d]) * 0.25;
    }
  }
  const dst = new F(w * h * 3);
  const brightness = 1 / (scale * scale);
  for (let y = 0, k = 0; y < h; y++) {
    const v0 = clamp((y + 0.5) / scale - 0.5, 0, v - 1),
      v1 = v0 | 0;
    const fy = v0 - v1,
      lo = v1 * u * 3,
      hi = min(v - 1, v1 + 1) * u * 3;
    for (let x = 0; x < w; x++, k += 3) {
      const u0 = clamp((x + 0.5) / scale - 0.5, 0, u - 1);
      const ix = u0 | 0,
        fx = u0 - ix;
      const a0 = 3 * ix,
        a1 = 3 * min(ix + 1, u - 1);
      for (let j = 0; j < 3; j++)
        dst[k + j] =
          brightness *
          ((a[lo + a0 + j] * (1 - fx) + a[lo + a1 + j] * fx) * (1 - fy) +
            (a[hi + a0 + j] * (1 - fx) + a[hi + a1 + j] * fx) * fy);
    }
  }
  return dst;
}
export function raster(cloud, options = {}) {
  const {
    width: w = 960,
    height: h = 540,
    time = 0,
    pose = hero,
    method = 'splat',
    quality = 'fine',
    brightness = 1,
    glow = 0.62,
  } = options;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 16 || h < 16 || w * h > 4200000)
    throw Error('输出尺寸超界');
  const world = options.world || sample(cloud, time);
  const cam = camera(pose, w, h);
  const pixels = new Uint8ClampedArray(w * h * 4);
  const rgb = new F(w * h * 3),
    light = new F(w * h * 3);
  const start = atmosphere(cam, cloud.local || method === 'depth', rgb, light);
  if (!cloud.local && start < h && method === 'splat') {
    if (quality !== 'draft') {
      const m = { ...options, waterRow: start, mirror: true };
      const water = projectSplats(cloud, world, cam, m);
      blend(cloud, cam, water, m, rgb, light);
    }
    waves(rgb, light, w, h, start, time);
  }
  const points = projectSplats(cloud, world, cam, options);
  blend(cloud, cam, points, options, rgb, light);
  const hasBloom = glow > 0 && method === 'splat' && !cloud.local;
  const small = hasBloom ? bloom(light, w, h, max(2, Math.round(h * 0.0076))) : null;
  const broad = hasBloom ? bloom(light, w, h, max(4, Math.round(h * 0.029))) : null;
  for (let y = 0, k = 0, j = 0; y < h; y++) {
    const dy = y / h - 0.5;
    for (let x = 0; x < w; x++, k += 3, j += 4) {
      const dx = x / w - 0.5;
      const tone = brightness * (cloud.local ? 1 : 1.053 - 0.88 * (dx * dx + dy * dy) ** 2);
      for (let c = 0; c < 3; c++) {
        const fx = hasBloom ? (small[k + c] * 0.96 + broad[k + c] * 1.27 + light[k + c] * 0.31) * glow : 0;
        const value = (rgb[k + c] + fx) * tone;
        pixels[j + c] = cloud.local ? value : table[clamp(value | 0, 0, 4095)];
      }
      pixels[j + 3] = 255;
    }
  }
  return { pixels, width: w, height: h, visible: points.count };
}
