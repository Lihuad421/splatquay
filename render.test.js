import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync, crc32 } from 'node:zlib';
import { camera, hero, shots, orbit, project, dot, cross, buildCloud, add } from './space.js';
import { harbor } from './port.js';
import { sample } from './motion.js';
import { raster, projectSplats } from './raster.js';
import { encode } from './png.js';
import { readClip, writeClip } from './tracks.js';
import { block, reference, boxPixels, bindProjection, bounds, dab, Stack, groups, numbers } from './cut.js';
import { difference } from './review.js';

const c = harbor(),
  cut = groups(c),
  small = { width: 320, height: 180 };
function approx(u, v, e = 1e-5) {
  assert.ok(Math.abs(u - v) < e, `${u} ≠ ${v}`);
}
function scene() {
  const g = buildCloud();
  g.tag(0);
  g.put([0, 0, 0], 0xff0000, 0.14);
  g.tag(1);
  g.put([0, 0, -2], 0x0000ff, 0.2);
  g.tag(2);
  g.put([0, 0, 8], 0x00ff00, 0.12);
  return { ...g.finish(), local: true };
}
const pose = { yaw: 0, pitch: 0, target: [0, 0, 0], radius: 5, fov: 52 };
test('preset camera bases are orthogonal and every target projects to center', () => {
  for (const p of shots) {
    const cam = camera(p, 832, 468),
      [x, y, z] = project(p.target, cam);
    approx(dot(cam.right, cam.up), 0);
    approx(dot(cam.forward, cam.right), 0);
    approx(dot(cross(cam.right, cam.up), cam.forward), -1);
    approx(x, 416);
    approx(y, 234);
    approx(z, p.radius);
  }
});
test('the motion and camera loop close at 12 seconds', () => {
  const a = sample(c, 0),
    b = sample(c, 1),
    m = sample(c, 0.25);
  let moved = 0,
    max = 0;
  for (let j = 0; j < a.length; j++) {
    max = Math.max(max, Math.abs(a[j] - b[j]));
    if (Math.abs(a[j] - m[j]) > 0.01) moved++;
  }
  assert.ok(max < 1e-5 && moved > 30000);
  for (const k of ['yaw', 'pitch', 'radius']) approx(orbit(0)[k], orbit(1)[k]);
});
test('conic projection matches the on-axis analytic 3σ radius and clips points behind the eye', () => {
  const a = scene(),
    cam = camera(pose, 301, 201);
  const { splats, count } = projectSplats(a, sample(a, 0), cam);
  assert.equal(count, 2);
  approx(splats[0], 150);
  approx(splats[1], 100);
  approx(splats[5], 3 * Math.sqrt(0.1 + ((0.14 * cam.f) / 5) ** 2));
  approx(splats[5], splats[6]);
  approx(splats[2] * splats[5] ** 2, 1024, 0.001);
  assert.equal(splats[26], 0);
});
test('source-over draws far before near regardless of authored order', () => {
  const a = scene(),
    opts = { pose, width: 301, height: 201 };
  const k = 4 * (301 * 100 + 150);
  const first = raster(a, opts),
    removed = raster(a, { ...opts, cut: groups(a, [0]) });
  assert.ok(first.pixels[k] > 230 && first.pixels[k + 2] < 30);
  assert.ok(removed.pixels[k + 2] > 200 && removed.pixels[k] < 10);
});
test('image modes, validity limits and dense coverage limit are enforced', () => {
  const a = scene();
  const opts = { ...small, pose };
  const variants = ['splat', 'dots', 'depth'].map((method) => raster(a, { ...opts, method }).pixels);
  assert.notDeepEqual(variants[0], variants[1]);
  assert.notDeepEqual(variants[1], variants[2]);
  assert.throws(() => raster(a, { width: 1 }));
  assert.throws(() => raster(a, { width: 5000, height: 5000 }));
  const g = buildCloud();
  for (let j = 0; j < 5000; j++) g.put([0, 0, 0], 0xddaaff, 2);
  assert.throws(() => raster({ ...g.finish(), local: true }, { pose, width: 256, height: 256 }), /过密/);
});
test('PNG chunks have valid checksums, dimensions, RGB and scanline length', () => {
  const pic = raster(c, small);
  const bytes = encode(pic);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  let pos = 8;
  for (const tag of ['IHDR', 'IDAT', 'IEND']) {
    const n = bytes.readUInt32BE(pos),
      body = bytes.subarray(pos + 8, pos + 8 + n);
    assert.equal(bytes.toString('ascii', pos + 4, pos + 8), tag);
    assert.equal(bytes.readUInt32BE(pos + n + 8), crc32(bytes.subarray(pos + 4, pos + n + 8)));
    if (tag === 'IHDR') {
      assert.equal(body.readUInt32BE(0), 320);
      assert.equal(body.readUInt32BE(4), 180);
    }
    if (tag === 'IDAT') {
      const rgb = inflateSync(body);
      assert.equal(rgb.length, 180 * 961);
      for (let i = 0; i < 3; i++) assert.equal(rgb[1 + i], pic.pixels[i]);
    }
    pos += n + 12;
  }
  assert.equal(bytes.length, pos);
});
test('freshly decoded survivor clip matches a physical cut, including reflections, at unseen time', () => {
  const copy = readClip(writeClip(c, cut));
  const opt = { ...small, time: 0.12, pose: shots[2] };
  const base = raster(c, opt),
    masked = raster(c, { ...opt, cut }),
    sent = raster(copy, opt);
  assert.deepEqual(masked.pixels, sent.pixels);
  assert.notEqual(difference(base, sent, null).changed, 0);
});
test('brush respects a front depth band, switches to through mode and can erase', () => {
  const a = scene(),
    v = bindProjection(a, pose, 0, 320, 180);
  const mask = groups(a, []);
  assert.equal(dab(v, mask, 160, 90, 15), 1);
  assert.deepEqual([...mask], [1, 0, 0]);
  assert.equal(dab(v, mask, 160, 90, 15, { through: true }), 1);
  assert.deepEqual([...mask], [1, 1, 0]);
  assert.equal(dab(v, mask, 160, 90, 15, { erase: true }), 1);
  assert.deepEqual([...mask], [0, 1, 0]);
  assert.equal(dab(v, mask, 0, 0, 3), 0);
  assert.equal(numbers(a, mask).bins[1], 1);
});
test('box stays in normalized viewport and disappears when selected point moves offscreen', () => {
  const a = scene(),
    mask = groups(a, [0]);
  const rect = reference(a, mask, pose, 0);
  assert.ok(rect[0] < 0.5 && rect[1] < 0.5 && rect[2] > 0.5 && rect[3] > 0.5);
  const away = { ...pose, target: add(pose.target, [10, 0, 0]) };
  assert.equal(bounds(bindProjection(a, away, 0, 640, 360), mask), null);
  assert.deepEqual(boxPixels([0.25, 0.25, 0.5, 0.5], 320, 180), [80, 45, 160, 90]);
});
test('screen cover is opaque within the rectangle and untouched outside', () => {
  const a = { width: 8, height: 4, pixels: new Uint8ClampedArray(128).fill(5) };
  const b = block(structuredClone(a), [0.25, 0.25, 0.5, 0.75]);
  let changed = 0;
  for (let i = 0; i < 32; i++)
    if (a.pixels[4 * i] !== b.pixels[4 * i]) {
      changed++;
      assert.equal(b.pixels[4 * i + 3], 255);
    }
  assert.equal(changed, 4);
});
test('selection stack resets its future on a branch and respects the stated bound', () => {
  const s = new Stack(new Uint8Array(3), 2);
  for (const m of [
    [1, 0, 0],
    [1, 1, 0],
    [1, 1, 1],
  ])
    assert.ok(s.set(new Uint8Array(m)));
  assert.ok(!s.set(s.mask.slice()));
  assert.ok(s.step());
  assert.ok(s.step());
  assert.ok(!s.step());
  assert.ok(s.step(false));
  s.set(new Uint8Array(3));
  assert.ok(!s.step(false));
});
