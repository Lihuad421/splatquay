import { sin, cos, TAU, min, max, clamp, seed } from './space.js';

// A procedural set extension for the harbor only. Imported clouds use a
// neutral backdrop. Atmosphere and water are not written to a PLY file.
const rng = seed(32754);
const lut = Float32Array.from({ length: 256 * 256 }, rng);
function noise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  const f = x - i,
    g = y - j,
    u = f * f * (3 - 2 * f),
    v = g * g * (3 - 2 * g);
  const a = (j & 255) << 8,
    b = ((j + 1) & 255) << 8,
    k = i & 255,
    l = (i + 1) & 255;
  const top = lut[a + k] + (lut[a + l] - lut[a + k]) * u;
  const bottom = lut[b + k] + (lut[b + l] - lut[b + k]) * u;
  return top + (bottom - top) * v - 0.5;
}
function space(x, y) {
  return (
    noise(x * 3, y * 5) * 0.51 +
    noise(x * 6, y * 11) * 0.31 +
    noise(x * 18 + 2, y * 24) * 0.17 +
    noise(x * 44, y * 73) * 0.09 +
    noise(x * 102, y * 150) * 0.041
  );
}
export function atmosphere(cam, local, rgb, light) {
  const { width: w, height: h, eye, f, forward: fw, right, up } = cam;
  const isWater = eye[1] > 0.02 && !local;
  let start = h;
  const horizon = h * 0.5 + (f * fw[1]) / up[1];
  for (let y = 0; y < h; y++) {
    const slope = (h * 0.5 - y - 0.5) / f;
    const top = fw[1] + up[1] * slope;
    const water = isWater && top < 0;
    if (water) start = min(y, start);
    // Camera follows the celestial dome when it orbits.
    const py = Math.abs(top);
    const fall = clamp((0.39 - py) * 2.57);
    const river = 1 / (1 + 118 * py * py);
    const starLine = (y - horizon) / f;
    for (let x = 0, i = y * w * 3; x < w; x++, i += 3) {
      const px = (x + 0.5 - w * 0.5) / f;
      if (local) {
        const k = 1 - min(1, (px * px + slope * slope) * 1.7);
        rgb[i] = 11 + k * 13;
        rgb[i + 1] = 14 + k * 16;
        rgb[i + 2] = 27 + k * 20;
        continue;
      }
      const u = right[0] * px + up[0] * slope + fw[0],
        v = right[2] * px + up[2] * slope + fw[2];
      const sx = u - 0.12 * v;
      const fog = space(sx + 0.32, py + 0.07);
      const curtain = clamp(0.44 + 1.99 * fog + py * 0.62);
      const tilt = py - 0.18 + 0.33 * sx - 0.064 * sin(sx * 16);
      const dust = clamp(0.87 - abs2(tilt) * 5 + fog * 0.72) * curtain;
      const e = fall * fall;
      let R = 12 + 46 * e + 99 * river + 69 * dust + 21 * fog;
      let G = 15 + 20 * e + 44 * river + 20 * dust + 29 * fog;
      let B = 54 + 60 * e + 47 * river + 100 * dust + 68 * fog;
      const star = lut[(y & 255) * 256 + (x & 255)];
      if (!water && star > 0.9957) {
        const val = (220 * (star - 0.9957)) / 0.0043;
        R += val * 0.84;
        G += val * 0.87;
        B += val;
      }
      // A distant, warm moon with thin oblique rings.
      const a = u - 0.317 + v * 0.012,
        b = py - 0.169;
      if (v < 0) {
        const dd = a * a + b * b;
        const halo = 1 / (1 + dd * 68);
        R += 106 * halo;
        G += 50 * halo;
        B += 32 * halo;
        const ring = Math.sqrt((a * 0.902 - b * 0.432) ** 2 + (b * 0.902 + a * 0.432) ** 2 * 22);
        if (dd < 0.00794) {
          const weight = 0.5 + 5.4 * b;
          const texture = 21 * noise(a * 41, b * 68) + 27 * noise(a * 30, b * 9);
          R = 255 + texture;
          G = 103 + 143 * weight + texture;
          B = 142 + 75 * weight + texture;
        }
        if (ring < 0.178 && ring > 0.119 && (dd > 0.00794 || a * 0.432 + b * 0.902 < 0)) {
          const m = 0.31 + 0.35 * cos(433 * ring) + 0.3 * cos(ring * 911);
          R += 108 * m;
          G += 81 * m;
          B += 57 * m;
        }
      }
      const tint = water ? 1 - 0.27 * clamp(py * 6) : 1;
      rgb[i] = R * tint;
      rgb[i + 1] = G * tint;
      rgb[i + 2] = B * tint;
      if (!water && star > 0.9996) {
        light[i] = 86;
        light[i + 1] = 128;
        light[i + 2] = 156;
      }
    }
  }
  return start;
}
function abs2(v) {
  return Math.abs(v);
}
export function waves(rgb, glow, w, h, start, time) {
  const a = new Float32Array(rgb.length - start * w * 3);
  const b = new Float32Array(a.length);
  const k = time * TAU;
  const ca = cos(k),
    sa = sin(k);
  const ht = max(1, h - start);
  for (let y = start; y < h; y++) {
    const v = (y - start) / ht;
    const fade = clamp((v - 0.014) * 3.88);
    const ease = fade * fade * (3 - 2 * fade);
    const z = v * v;
    const ty = (y / h) * 312;
    const base = sin(ty * 2.3 + 2 * k) * 0.7;
    const aa = noise(5 + sa, ty) * 0.72;
    for (let x = 0, i = (y - start) * w * 3; x < w; x++, i += 3) {
      const ux = (x / h) * 12;
      const n = noise(ux + sa, ty + ca * 0.19) + 0.42 * noise(ux * 7 - ca, ty * 3 + sa);
      const dx = base + aa + n * 2.55;
      const j = clamp((x + dx * h * (0.003 + 0.019 * z)) | 0, 0, w - 1);
      const l = clamp((y + n * h * (0.018 + 0.14 * z) + aa * 4) | 0, start, h - 1);
      const source = (l * w + j) * 3;
      const shine = max(0, n - 0.278) * min(1, v * 3.2);
      const amount = 0.43 + 0.17 * n - 0.16 * z;
      const original = (y * w + x) * 3;
      a[i] = rgb[original] * (1 - ease) + ease * (rgb[source] * amount + 5 + 45 * shine);
      a[i + 1] = rgb[original + 1] * (1 - ease) + ease * (rgb[source + 1] * amount + 10 + 123 * shine);
      a[i + 2] =
        rgb[original + 2] * (1 - ease) + ease * (rgb[source + 2] * (amount + 0.084) + 26 + 195 * shine);
      b[i] = glow[source] * 0.56;
      b[i + 1] = glow[source + 1] * 0.51;
      b[i + 2] = glow[source + 2] * 0.59;
    }
  }
  rgb.set(a, start * w * 3);
  glow.set(b, start * w * 3);
}
