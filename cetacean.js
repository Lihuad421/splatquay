// Surface sampling of an imaginary baleen whale, in meters in the art scene.
// u runs from the rostrum to the tail stock, a wraps around each cross section.
import {
  TAU,
  sin,
  cos,
  abs,
  pow,
  sqrt,
  clamp,
  add,
  seed,
  mix,
  times,
  minus,
  norm,
  vector,
} from './space.js';
const knots = [
  [0, 0],
  [0.012, 0.41],
  [0.038, 0.67],
  [0.1, 0.91],
  [0.2, 1],
  [0.29, 0.96],
  [0.41, 0.85],
  [0.54, 0.69],
  [0.68, 0.46],
  [0.79, 0.32],
  [0.92, 0.185],
  [1, 0.115],
];
function width(s) {
  if (s <= 0) return 0;
  for (let j = 1; j < knots.length; j++) {
    const [u, b] = knots[j],
      [v, a] = knots[j - 1];
    if (s <= u) {
      const t = (s - v) / (u - v);
      const m0 = j === 1 ? (b - a) * 1.65 : ((b - knots[j - 2][1]) / (u - knots[j - 2][0])) * (u - v);
      const m1 = j === knots.length - 1 ? b - a : ((knots[j + 1][1] - a) / (knots[j + 1][0] - v)) * (u - v);
      return a + (b - a) * t * t * (3 - 2 * t) + m0 * t * (1 - t) * (1 - t) - m1 * t * t * (1 - t);
    }
  }
  return 0.115;
}
function body(u, a) {
  const r = width(u);
  const top = sin(a);
  return [
    -8.22 + u * 15.62,
    7.24 -
      0.43 * sin(4.7 * u) +
      2.47 * pow(u, 3) +
      r * (top > 0 ? 2.15 : 1.96) * top +
      0.67 * Math.exp(-8 * u),
    2.2 - 5.15 * u + 1.1 * sin(4.3 * u) + r * 2.03 * cos(a),
  ];
}
function hue(u, a, rnd) {
  const up = sin(a),
    front = cos(a);
  const streak = sin(30 * a + 6 * u + sin(30 * u)) * 0.04 + 0.09 * sin(a * 8 - 7 * u);
  const mouth = -0.06 - 0.58 * clamp((u - 0.035) * 4.1);
  const edge = 0.5 + 0.5 * sin(1.7 * a + 6 * u);
  let c = mix(0x162876, 0x1764bd, front * 0.25 + up * 0.6 + streak + 0.24);
  c = mix(c, 0x44e0ff, pow(clamp(up * 0.91 + front * 0.16 + streak), 2.9));
  c = mix(c, 0x886dfa, clamp(u - 0.35) * 0.9 + 0.19 * edge);
  let light = 0;
  if (up < mouth) {
    // White ventral grooves turning back from the mouth.
    const curve = a * 51 + u * 9 + sin(u * 8) * 1.2;
    c = mix(0xc3f7ff, 0x5ecbfe, (1 + up) * 0.68 + 0.21 * cos(curve));
    c = mix(c, 0x2852ad, pow(0.5 + 0.5 * cos(curve), 2) * 0.68);
    c = mix(c, 0x425ddd, clamp((u - 0.35) * 1.4));
    light = 0.11;
  } else {
    const mark =
      sin(u * 54 + a * 18 + 1.77 * sin(a * 7 - u * 22) + sin(27 * u - a * 3)) +
      0.5 * Math.sin(a * 44 + u * 86 + sin(u * 9 + a * 18));
    if (mark > 1.08) {
      c = mix(c, 0x71fbff, (mark - 1.08) * 1.82);
      light = 0.24;
    }
    const band = up - 0.28 - 0.11 * sin(14 * u + 0.4) - 0.078 * cos(24 * u);
    if (Math.abs(band) < 0.027 && u > 0.2) {
      c = mix(c, 0x43faff, 0.85);
      light = 0.32;
    }
  }
  if (up > 0.94) {
    c = mix(c, 0xd7ffff, (up - 0.94) * 14);
    light = 0.45;
  }
  if (up < -0.93) {
    c = mix(c, 0xfaf2ff, (-up - 0.93) * 9);
    light = 0.29;
  }
  return [times(c, 0.89 + rnd() * 0.21), light];
}
export function makeWhale(q) {
  const rnd = seed(8197),
    { tag, put, beam } = q;
  tag(1, 1);
  function patch(p, u, r, c, halo = 0, v = null, s = 1) {
    put(p, c, r, 0.969, halo, v, s, u);
  }
  const U = 213;
  for (let j = 0; j <= U; j++) {
    const u = pow(j / U, 1.15);
    const pieces = Math.ceil(19 + width(u) * 165);
    for (let k = 0; k < pieces; k++) {
      const a = ((k + 0.5 * (j % 2) + 0.28 * rnd()) * TAU) / pieces;
      const p = body(u, a);
      const [c, g] = hue(u, a, rnd);
      const ax = minus(body(u + 0.003, a), p);
      const rad = 0.048 + 0.006 * width(u);
      patch(p, u, rad, c, g, ax, 1.15 + clamp((0.05 - u) * 55));
    }
  }
  // Two lobes in a banked fluke. The center notch and tips are distinct.
  for (let side of [-1, 1]) {
    for (let j = 0; j <= 53; j++) {
      const v = j / 53;
      const wide = 0.3 * (1 - v) + 1.05 * pow(sin(Math.PI * v), 0.63);
      for (let k = 0; k <= 24; k++) {
        const w = k / 24 - 0.48;
        const x = 7.26 + v * v * 2.06 + v * 0.77 + wide * w * (side < 0 ? 2.26 : 1.7);
        const t = side * v * 3.52;
        const y = 10.06 - t * 0.65 - 0.28 * sin(3.5 * v) + wide * w * (side < 0 ? -0.51 : 0.74);
        const z = -3.92 + t * 0.83 + wide * w * 0.66;
        let c = mix(0x2f53c2, 0x6cfaff, k / 24 + 0.25 * sin(11 * v + w));
        if (k < 3 || k > 22 || v > 0.92) c = mix(c, 0xeffdff, 0.64);
        patch(
          [x, y, z],
          1,
          0.075,
          times(c, 0.83 + 0.25 * rnd()),
          0.14,
          v > 0.7 ? [1, -side, side] : null,
          1.22
        );
      }
    }
  }
  // A swept dorsal and both long pectorals.
  for (let j = 0; j <= 22; j++)
    for (let k = 0; k <= 15; k++) {
      const v = j / 22,
        w = k / 15;
      const p = body(0.55 + 0.132 * v, TAU * 0.25);
      patch(
        [p[0] + w * 1.6 * pow(1 - v, 1.67), p[1] + v * v * 1.03 - w * 0.26 * (1 - v) - 0.06, p[2]],
        0.6,
        0.074,
        mix(0x2059ce, 0x86f8ff, 1 - w),
        0.13
      );
    }
  for (let side of [-1, 1]) {
    tag(1, 2);
    const base = body(0.292, side === 1 ? -0.45 : Math.PI + 0.45);
    for (let j = 0; j <= 76; j++) {
      const v = j / 76;
      const dir = [2.75 + 1.87 * v, -3.45 + 4 * v, side * (2.11 - v)];
      for (let k = 0; k <= 25; k++) {
        const u = k / 25;
        const w = (0.36 + 0.95 * sqrt(sin(Math.PI * v))) * (u - 0.5) * (1 - 0.51 * v);
        let p = add(base, [
          2.37 * v + 1.35 * v * v + w,
          -3.38 * v + 0.69 * v * v + 0.97 * w + 0.21 * sin(v * TAU),
          side * (2.3 * v - 0.35 * v * v) + w * 0.3,
        ]);
        let c = mix(0x17255e, 0x43adf4, u + (rnd() - 0.5) * 0.23);
        if (u < 0.19 || v > 0.87 || k === 25) c = mix(c, 0xdbffff, 0.71);
        if ((j * 3 + k) % 17 === 2) c = mix(c, 0x6fffff, 0.68);
        patch(p, 0.29 + 0.16 * v, 0.054, c, u < 0.1 ? 0.33 : 0.018, dir, 1.27);
      }
    }
  }
  tag(1, 1);
  for (let side of [-1, 1]) {
    // Arch the lip beneath the eye.
    for (let i = 1; i <= 84; i++) {
      const u = i * 0.00344;
      const a = Math.asin(-0.066 - 0.57 * clamp((u - 0.035) * 4.1));
      const p = add(body(u, side > 0 ? a : Math.PI - a), [0, 0, side * 0.075]);
      patch(p, u, 0.052, 0x0d2550, 0, [1, -0.1, 0], 1.1);
      patch(add(p, [-0.012, -0.065, side * 0.006]), u, 0.036, 0xf7ffff, 0.62);
    }
    const p = body(0.222, side > 0 ? -0.207 : Math.PI + 0.207);
    const at = (z, dx = 0, dy = 0) => add(p, [dx, dy, z * side]);
    for (let k = 0; k < 28; k++)
      patch(
        at(0.098, 0.194 * cos((k * TAU) / 28), 0.13 * sin((k * TAU) / 28)),
        0.222,
        0.058,
        0x97eafa,
        0.12
      );
    for (let k = 0; k < 10; k++)
      patch(at(0.155, 0.107 * cos((k * TAU) / 10), 0.078 * sin((k * TAU) / 10)), 0.222, 0.074, 0x091635);
    patch(at(0.23), 0.222, 0.082, 0xffcf59, 0.46);
    patch(at(0.295), 0.222, 0.059, 0x150d3b);
    patch(at(0.34, -0.042, 0.042), 0.222, 0.028, 0xffffff, 0.68);
  }
  for (let j = 0; j < 980; j++) {
    const u = 0.015 + rnd() * 0.95,
      a = rnd() * TAU;
    if (sin(a) < -0.39) continue;
    const p = add(body(u, a), [-0.028, 0.088 * sin(a), 0.108 * cos(a)]);
    patch(p, u, 0.012 + 0.031 * pow(rnd(), 3), rnd() > 0.12 ? 0x91ffff : 0xffffef, 0.53);
  }
  for (let j = 0; j < 13; j++) {
    const p = body(0.025 + 0.081 * rnd(), rnd() * 1.4);
    patch(add(p, [-0.04, 0.07, 0.025]), 0.07, 0.064, 0x97edff, 0.24);
  }
  // Streamers and a swept constellation in the wake.
  for (let row = 0; row < 7; row++) {
    const hue = [0xabfcff, 0x708cff, 0x8eabff, 0x4efaff, 0xedaaff, 0x54e5ff, 0x7f93ff][row];
    function streamer(v) {
      return [
        4.46 + v * 11,
        7.44 + v * (3.72 - row * 0.79) + 0.77 * sin(5 * v + row * 0.33),
        -4.25 - row * 0.33 + 1.34 * cos(v * 3 + row),
      ];
    }
    for (let j = 0; j < 128; j++) {
      let v = j / 128,
        p = streamer(v);
      put(
        p,
        hue,
        0.018 + rnd() * 0.016,
        0.64 * (1 - v),
        1,
        minus(streamer(v + 0.01), p),
        2.9,
        0.77 + 0.23 * v
      );
      put(
        add(p, [rnd() * 0.35, rnd() * 0.46, rnd() * 0.69]),
        hue,
        rnd() * 0.04 + 0.01,
        0.75,
        0.48,
        null,
        1,
        0.77 + 0.23 * v
      );
    }
  }
}
