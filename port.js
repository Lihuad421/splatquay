import {
  TAU,
  abs,
  sin,
  cos,
  pow,
  sqrt,
  max,
  min,
  mix,
  times,
  vector,
  seed,
  add,
  minus,
  clamp,
  buildCloud,
} from './space.js';
import { makeWhale } from './cetacean.js';

const gold = 0xffbe62,
  hot = 0xff5a4c,
  ice = 0x65e6ff,
  neon = 0xff52aa;
function city(q) {
  const { put, beam, tag } = q,
    r = seed(86034);
  tag(0);
  for (let i = 0; i < 84; i++) {
    const x = (i - 42) * 0.79 + r() * 0.6,
      z = -12 - r() * 15;
    const y = 1.53 + r() * 3.6 + pow(clamp(abs(x) / 26), 2) * r() * 13;
    const w = 0.52 + r() * 1.2;
    const base = mix(0x18164d, 0x482d79, r());
    const light = [0x7c93fb, 0xfe7897, 0x68d6fc, 0x8979fe][i % 4];
    for (let k = 0; k < 4; k++)
      beam(
        [x + w * (k - 1.5) * 0.27, 0, z],
        [x + w * (k - 1.5) * 0.27, y - 0.3, z],
        base,
        w * 0.205,
        0,
        0.99,
        2
      );
    for (let k = 0; k < y / 0.27; k++) {
      const cy = k * 0.265;
      for (let j = -2; j <= 2; j++)
        if (r() < 0.43) {
          put(
            [x + j * w * 0.189, cy, z + w * 0.365],
            mix(base, light, 0.36 + r() * 0.64),
            0.033,
            0.79,
            0.16,
            [1, 0, 0],
            1.65
          );
        }
    }
    beam([x - 0.45 * w, 0.12, z + 0.21], [x - 0.45 * w, y, z + 0.21], light, 0.032, 0.26, 0.74);
    if (r() < 0.37) {
      beam([x, y - 0.5, z], [x, y + 1.36, z], base, 0.055);
      put([x, y + 1.36, z], neon, 0.083, 1, 1.4);
    } else beam([x - w / 2, y, z + 0.21], [x + w / 2, y, z + 0.21], light, 0.042, 0.38);
  }
  // The two arc railways rise behind the harbor.
  for (const k of [-1, 1]) {
    for (let i = 0; i < 45; i++) {
      const x = k * (i * 0.6 + 1),
        y = 1.6 + i * 0.059 + 0.32 * sin(i * 0.21);
      const a = [x, y, -9 + k * 2 + sin(i * 0.16)],
        b = [x + k * 0.62, y + 0.04, -9 + k * 2 + sin((i + 1) * 0.16)];
      beam(a, b, 0x1b1947, 0.149);
      beam(add(a, [0, 0.141, 0.14]), add(b, [0, 0.141, 0.14]), k === 1 ? ice : neon, 0.033, 0.57);
      if (i % 3 === 1) beam(a, [a[0], 0, a[2]], 0x352353, 0.113);
    }
  }
}
function tower(q, x, z, size, floors, r) {
  const { put, tag } = q;
  tag(2);
  function pt(l, h, d) {
    return [x + l * size, h * size, z + d * size];
  }
  function line(a, b, c, w, g = 0, alpha = 0.987, d = 1) {
    q.beam(pt(...a), pt(...b), c, w * size, g, alpha, d);
  }
  function lamp(l, y, d, w) {
    put(pt(l, y, d), 0xff4137, 0.153 * w * size, 1, 0.92, [0, 1, 0], 1.24);
    put(pt(l, y + 0.034, d + 0.11 * w), 0xffbc46, 0.116 * w * size, 0.97, 1.1, [0, 1, 0], 1.22);
    put(pt(l - 0.044 * w, y + 0.05 * w, d + 0.21 * w), 0xffffbe, 0.039 * w * size, 1, 1.1, [0, 1, 0], 1.45);
    line([l, y - 0.178 * w, d], [l, y - 0.34 * w, d], 0xff574a, 0.02, 0.2);
  }
  for (let j = 0; j < floors; j++) {
    const w = 2.39 - 0.245 * j,
      inner = w * 0.62,
      h = 1.42 + j * 1.6;
    // Carved timber frame, recessed screens and balcony rails.
    for (let k = 0; k < 10; k++) {
      const zz = 0.94 * inner * ((k / 9) * 2 - 1);
      line([-inner, h + 0.37, zz], [inner, h + 0.37, zz], 0x481f45, 0.327, 0, 0.99, 1.6);
    }
    for (let k = -6; k <= 6; k++) {
      const c = (k * inner) / 6;
      for (let side of [1, -1]) {
        const paint = mix(0xfe5253, 0xffc065, 0.3 + 0.6 * r());
        line([c, h, side * inner], [c, h + 0.93, side * inner], paint, 0.087, 0.37, 0.99, 1.27);
        line([side * inner, h, c], [side * inner, h + 0.93, c], paint, 0.074, 0.34);
        if (k % 2 === 0) {
          line([c, h, side * (inner + 0.11)], [c, h + 1.05, side * (inner + 0.11)], 0x77223e, 0.058);
          line([side * (inner + 0.11), h, c], [side * (inner + 0.11), h + 1.05, c], 0x913047, 0.058);
        }
      }
    }
    for (const side of [-1, 1]) {
      for (const y of [h + 0.07, h + 0.34, h + 0.6, h + 0.89]) {
        const d = side * (inner + 0.088);
        line([-inner, y, d], [inner, y, d], 0x903349, 0.025);
        line([d, y, -inner], [d, y, inner], 0x973247, 0.026);
      }
      for (let k = -4; k <= 4; k++) {
        const c = (k * inner) / 3;
        line([c, h - 0.12, side * 0.85 * w], [c, h + 0.36, side * 0.85 * w], 0xe73a52, 0.045, 0.08);
        line([side * 0.85 * w, h - 0.12, c], [side * 0.85 * w, h + 0.36, c], 0xe73a52, 0.045);
      }
      for (const y of [h - 0.08, h + 0.28]) {
        line([-0.86 * w, y, side * 0.86 * w], [0.86 * w, y, side * 0.86 * w], 0xe8443d, 0.058, 0.14);
        line([side * 0.86 * w, y, -0.86 * w], [side * 0.86 * w, y, 0.86 * w], 0xe8443d, 0.058, 0.14);
      }
      line(
        [-0.89 * w, h - 0.157, 0.91 * w * side],
        [0.89 * w, h - 0.157, 0.91 * w * side],
        gold,
        0.039,
        0.64
      );
      if (size > 0.59) {
        lamp(side * 0.79 * w, h + 0.54, inner + 0.44, 0.85);
        lamp(side * 0.42 * w, h + 0.61, inner + 0.4, 0.58);
      }
    }
    // A flared four-sided roof with blue tiling and illuminated eaves.
    for (let k = 0; k < 11; k++) {
      const v = k / 10;
      const span = w * (0.15 + 0.87 * v);
      const y = h + 1.74 - 0.92 * sqrt(v);
      const shade = mix(0x176695, 0x100e3c, 0.12 + 0.82 * v);
      for (const side of [-1, 1]) {
        for (let part = 0; part < 8; part++) {
          const end = (t) => [span * t, y + 0.39 * pow(abs(t), 4) * v, side * span];
          const a = end(part / 4 - 1),
            b = end((part + 1) / 4 - 1);
          const c = times(shade, 0.75 + 0.3 * r());
          line(a, b, c, 0.123);
          line(a.slice().reverse(), b.slice().reverse(), c, 0.123);
          if (k === 10) {
            line(add(a, [0, -0.075, side * 0.118]), add(b, [0, -0.075, side * 0.118]), 0xffa651, 0.041, 1);
            line(add(a, [0, 0.109, side * 0.04]), add(b, [0, 0.109, side * 0.04]), 0x6fbeff, 0.038, 0.46);
            line(
              add(a.slice().reverse(), [side * 0.118, -0.075, 0]),
              add(b.slice().reverse(), [side * 0.118, -0.075, 0]),
              0xf87c35,
              0.044,
              0.77
            );
            if (part === 0 || part === 7)
              put(pt(a[0], a[1] + 0.01, a[2] + 0.17 * side), 0xffefe2, 0.064 * size, 1, 1.18);
          }
        }
      }
    }
  }
  const end = 1.42 + floors * 1.6;
  line([0, end, 0], [0, end + 1.36, 0], gold, 0.043, 0.36);
  for (let i = 0; i < 6; i++)
    put(pt(0, end + i * 0.138 + 0.124, 0), gold, (0.19 - i * 0.021) * size, 0.96, 0.39);
  put(pt(0, end + 1.38, 0), 0xffeb97, 0.07 * size, 1, 1.7);
  for (const side of [-1, 1]) {
    line([1.62 * side, 0, 1.53], [1.62 * side, 1.64, 1.53], 0x9b2940, 0.143);
    line([1.62 * side, 0, -1.53], [1.62 * side, 1.64, -1.53], 0x901c39, 0.124);
  }
}
function shores(q) {
  const { tag, beam, put } = q,
    r = seed(28762);
  tag(0);
  for (const side of [-1, 1]) {
    for (let j = 0; j < 54; j++) {
      const x = side * (4.51 + j * 0.207),
        z = 4.6 - abs(x) * 0.25;
      beam([x, 0.51, z], [x, 0.51, -10], mix(0x15122c, 0x361c50, r()), 0.411, 0, 0.99, 1.28);
      beam([x, 0.11, z], [x, 0.85, z], 0x18112d, 0.175);
      if (j % 2) {
        beam([x, 0.71, z + 0.2], [x, 1.5, z + 0.2], 0xa32a4c, 0.049);
        put([x, 1.497, z + 0.22], 0xffba61, 0.059, 0.97, 0.74);
      }
      if (j > 4 && j % 3 === 1) {
        const h = 1.57 + r() * 0.74;
        beam([x, 0.75, z - 0.92], [x, h, z - 0.92], 0x341126, 0.037);
        put([x, h, z - 0.92], 0xff453d, 0.118, 0.98, 0.83, [0, 1, 0], 1.4);
        put([x, h + 0.02, z - 0.81], 0xffb848, 0.078, 0.98, 0.88, [0, 1, 0], 1.34);
      }
    }
    for (const h of [1.07, 1.41])
      beam([4.5 * side, h, 3.72], [15.6 * side, h, 0.92], 0xc53750, 0.055, 0.09);
  }
  // Crescent bridge tracing the lower edge of the whale.
  function arc(t, z, h) {
    const x = t * 2 - 1;
    return [x * 6.8, h + 1.12 + 1.189 * cos(x * 1.49), z];
  }
  for (let i = 0; i < 74; i++) {
    const t = i / 74,
      u = (i + 1) / 74;
    beam(arc(t, -0.73, 0), arc(t, -3.02, 0), 0x441437, 0.125, 0, 0.99, 1.5);
    for (const z of [-0.68, -3]) {
      for (const h of [-0.298, -0.105, 0.58, 0.35]) {
        const trim = h === -0.298;
        beam(
          arc(t, z, h),
          arc(u, z, h),
          trim ? 0xff8463 : 0xe44745,
          trim ? 0.061 : 0.063,
          trim ? 0.58 : 0.078
        );
      }
      if (i % 2 === 0) beam(arc(t, z, 0), arc(t, z, 0.657), 0x9c123a, 0.041);
      if (i % 6 === 0) {
        beam(arc(t, z, 0.55), arc(t, z, 1.08), 0x552045, 0.042);
        put(arc(t, z, 1.057), 0xff5d31, 0.115, 0.96, 1.14, [0, 1, 0], 1.37);
        put(arc(t, z + 0.09, 1.1), 0xffdf77, 0.083, 1, 0.7);
      }
      if (i % 13 === 0 && abs(t - 0.5) > 0.24) beam(arc(t, z, -0.06), arc(t, z, -2.22), 0x641738, 0.092);
    }
  }
  // Low, painted ferries below the bridge.
  for (let j = 0; j < 5; j++) {
    const x = [-3.2, 0.45, 4.8, -7.1, 7.6][j],
      z = [6.1, 8.9, 6.7, 10.5, 10.2][j];
    tag(5, 6, j * 2);
    for (let k = -19; k <= 19; k++) {
      const d = k / 19;
      put([x + d, 0.129 + 0.23 * d ** 4, z], 0x201732, 0.093, 0.999, 0, [0, 0, 1], 2.5);
      put([x + d, 0.221 + 0.225 * d ** 4, z + 0.19], 0xd74653, 0.029, 0.92, 0.18);
      if (abs(d) < 0.53) {
        put([x + d, 0.386, z], 0x802346, 0.106, 1, 0, [0, 1, 0], 1.9);
        if (k % 4 !== 1) beam([x + d, 0.302, z + 0.172], [x + d, 0.548, z + 0.172], 0xff9b42, 0.037, 0.3);
        else beam([x + d, 0.25, z + 0.22], [x + d, 0.617, z + 0.22], 0x2b1634, 0.026);
      }
      if (abs(d) < 0.63) {
        put([x + d, 0.58 + 0.15 * abs(d) ** 2, z], 0x1b214a, 0.082, 1, 0, [0, 0, 1], 2.88);
        put([x + d, 0.665 + 0.15 * abs(d) ** 2, z + 0.091], 0x75479e, 0.031, 0.95, 0.1);
      }
    }
    beam([x + 0.697, 0.2, z], [x + 0.708, 1.04, z], 0x301433, 0.029);
    beam([x + 0.674, 1.04, z], [x + 0.94, 1.04, z], 0x301433, 0.023);
    put([x + 0.89, 0.906, z], 0xff6837, 0.073, 0.99, 0.81, [0, 1, 0], 1.19);
  }
}
function blossoms(q) {
  const { tag, put, beam } = q,
    r = seed(50282);
  tag(7);
  function twig(p, angle, len, d) {
    const a = add(p, [cos(angle) * len, sin(angle) * len, (r() - 0.55) * len]);
    beam(p, a, mix(0x210f33, 0x6c284e, r() * 0.58), 0.035 + d * d * 0.012, 0, 0.998, 1.56);
    if (d > 0) {
      twig(a, angle + 0.34 + r() * 0.45, len * (0.48 + 0.3 * r()), d - 1);
      twig(a, angle - 0.12 - r() * 0.84, len * (0.5 + 0.31 * r()), d - 1);
      if (d >= 2) twig(a, angle + (r() - 0.5), len * 0.42, d - 1);
    }
    if (d <= 1) {
      for (let i = 0; i < 56; i++) {
        const y = (r() - 0.45) * 0.86;
        const c = mix(0x430e42, 0xff368c, 0.42 + y + r() * 0.37);
        put(
          add(a, [(r() - 0.5) * 1.49, y, r() - 0.5]),
          r() < 0.165 ? 0xffabd4 : c,
          0.027 + r() * 0.134,
          0.9,
          0.012
        );
      }
      for (let i = 0; i < 30; i++)
        put(
          add(a, [(r() - 0.5) * 1.48, -0.2 + r() * 0.7, r() * 0.72]),
          r() < 0.4 ? 0xffecf2 : 0xff80be,
          0.013 + r() * 0.035,
          0.95,
          0.21
        );
    }
  }
  twig([-10.37, 0, 9.28], 1.13, 1.67, 4);
  twig([10.47, 0, 8.06], 1.95, 2.08, 4);
  twig([-7.99, 0.6, 0.1], 1.58, 1.2, 3);
  twig([6.7, 0.6, -2], 1.36, 1.28, 3);
}
function lanterns(q) {
  const { tag, put, beam } = q,
    r = seed(94107);
  for (let i = 0; i < 92; i++) {
    const x = (r() - 0.5) * 36,
      y = 3 + r() * 12,
      z = -12 + r() * 15;
    const d = 0.042 + r() ** 2 * 0.117;
    tag(5, 4, i * 5);
    put([x, y, z], 0xff5133, d, 0.93, 0.91, [0, 1, 0], 1.33);
    put([x, y - 0.015, z + d * 0.75], 0xffd770, d * 0.59, 0.98, 1.23, [0, 1, 0], 1.56);
  }
  // A commissioned prototype lantern. Its row ids move together.
  tag(3, 3);
  const l = [2.98, 4.87, 6.55];
  for (let i = 0; i < 15; i++) {
    const v = i / 14;
    const y = (v - 0.5) * 1.16;
    const w = 0.355 + 0.16 * sin(Math.PI * v);
    for (let j = 0; j < 35; j++) {
      const a = (j * TAU) / 35;
      const p = add(l, [w * cos(a), y, w * sin(a)]);
      put(
        p,
        i % 14 === 0
          ? 0x913043
          : j % 5 === 0
            ? 0xf46027
            : mix(0xff6050, 0xffde6a, 0.46 + 0.54 * sin(Math.PI * v)),
        0.059,
        0.96,
        0.23
      );
    }
  }
  for (const side of [-1, 1]) {
    beam(add(l, [0.36 * side, 0.61, 0]), add(l, [0, 0.881, 0]), gold, 0.022, 0.57);
    beam(add(l, [0, 0.32, 0.52]), add(l, [0.235 * side, 0, 0.52]), 0xb52a45, 0.035, 0.1);
    beam(add(l, [0.235 * side, 0, 0.52]), add(l, [0, -0.31, 0.52]), 0xb52a45, 0.035, 0.1);
    beam(add(l, [side * 0.265, -0.56, 0]), add(l, [side * 0.36, -1.1, 0]), 0xff6957, 0.031, 0.66);
  }
  put(add(l, [0, 0, 0.58]), 0xff4e79, 0.097, 1, 0.44);
  put(add(l, [0, 0.881, 0]), 0xffc56a, 0.061, 0.97, 1.2);
  // A small floating registration mark next to the bridge.
  tag(4);
  for (let level = 0; level < 2; level++)
    for (let j = 0; j < 6; j++) {
      const point = (n) => [
        -4.58 + (0.48 - 0.175 * level) * sin((n * TAU) / 6),
        3.85 + (0.48 - 0.175 * level) * cos((n * TAU) / 6),
        5.12,
      ];
      beam(point(j), point(j + 1), level ? 0xffd3f8 : ice, 0.029, 0.46);
    }
  tag(6, 5);
  for (let j = 0; j < 2200; j++) {
    const p = [(r() - 0.5) * 32, r() * 15 - 1, -9 + 22 * r()];
    put(
      p,
      [0x56deff, 0xff71be, 0xffc880, 0x9fa3ff][j % 4],
      0.005 + 0.027 * r() ** 2,
      0.38 + r() * 0.55,
      0.73,
      null,
      1,
      TAU * r()
    );
  }
  tag(8, 4, 3);
  for (const [x, y] of [
    [-1.4, 0],
    [1.4, 1],
  ])
    for (let j = 0; j < 7; j++) {
      const pt = [x * 4.31 + j * 0.133, 9.83 + y + sin(j * 0.7) * 0.21, -2.72];
      put(pt, j % 2 ? 0xff7dcb : 0xffdbec, 0.052, 0.94, 1.21);
    }
}
export function harbor() {
  const q = buildCloud();
  const r = seed(61);
  city(q);
  for (const [x, z, h, n] of [
    [-13.51, -2, 1.17, 5],
    [12.26, -1.8, 1.01, 4],
    [-7.94, -6, 0.72, 3],
    [7.8, -5.34, 0.65, 4],
    [-16.38, 1, 0.78, 3],
    [17, -1, 1, 5],
    [-6.1, 1.75, 0.53, 2],
    [6.24, 1.66, 0.56, 2],
  ]) {
    tower(q, x, z, h, n, r);
  }
  shores(q);
  blossoms(q);
  lanterns(q);
  makeWhale(q);
  return q.finish();
}
