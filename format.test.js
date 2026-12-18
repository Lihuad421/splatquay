import test from 'node:test';
import assert from 'node:assert/strict';
import { N, buildCloud, seed, seq } from './space.js';
import { harbor } from './port.js';
import { fromAxes, toAxes } from './covariance.js';
import { readClip, writeClip, verifyClip, fit, angles } from './tracks.js';
import { readPLY, writePLY, verifyPLY } from './ply.js';
import { sample } from './motion.js';
import { groups } from './cut.js';

const c = harbor(),
  cut = groups(c);
const ascii = (lines, body, n = 1) =>
  Buffer.from(
    [
      'ply',
      'format ascii 1.0',
      'comment generated test',
      'element vertex ' + n,
      ...lines.map((l) => 'property ' + l),
      'end_header',
      body,
      '',
    ].join('\r\n')
  );
const axes = 'xyz'.split('').map((k) => 'float ' + k);
const rgb = [...axes, 'uchar red', 'uchar green', 'uchar blue'];
const dc = ['0', '1', '2'].map((i) => 'float f_dc_' + i);
const scale = ['0', '1', '2'].map((i) => 'float scale_' + i),
  rot = ['0', '1', '2', '3'].map((i) => 'float rot_' + i);

test('Jacobi factorization preserves a strongly anisotropic covariance', () => {
  const r = seed(782);
  for (let i = 0; i < 1500; i++) {
    const s = seq(3, () => 10 ** (r() * 6 - 4)),
      q = seq(4, () => r() - 0.5);
    const cov = fromAxes(s, q),
      a = toAxes(cov);
    assert.ok(Math.abs(Math.hypot(...a.rot) - 1) < 1e-10);
    const back = fromAxes(a.scale, a.rot);
    assert.ok(back.every((x, k) => Math.abs(x - cov[k]) < 1e-9 * Math.max(...cov)));
  }
});
test('repeated eigenvalues and near half-turn rotations survive refactorization', () => {
  for (const q of [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
    [0.000001, 1, 2, 3],
  ]) {
    const a = fromAxes([1, 1, 0.5], q),
      m = toAxes(a),
      b = fromAxes(m.scale, m.rot);
    assert.ok(a.every((x, i) => Math.abs(x - b[i]) < 1e-9));
  }
  assert.throws(() => fromAxes([2, 2, 2], [0, 0, 0, 0]));
});
test('authored loop has a consistent schema across all 112,384 splats', () => {
  assert.equal(c.p.length, c.n * N);
  assert.equal(c.n, 112384);
  assert.equal(c.counts[3], 555);
  assert.equal(
    c.counts.reduce((a, b) => a + b, 0),
    c.n
  );
  const file = writeClip(c);
  assert.equal(file.byteLength, 16 + c.n * N * 4);
  assert.deepEqual(readClip(file).p, c.p);
});
test('clipping removes the entire moving group and preserves every retained field', () => {
  const file = writeClip(c, cut);
  const out = readClip(file);
  assert.equal(out.n, 111829);
  assert.equal(out.counts[3], 0);
  assert.equal(out.counts[1], c.counts[1]);
  assert.deepEqual(verifyClip(c, cut, file), {
    format: 'SQD1',
    excluded: 555,
    records: 111829,
    fieldsCompared: 1901093,
  });
  assert.throws(() => verifyClip(c, cut, writeClip(c)), /数量/);
  assert.throws(() => writeClip(c, new Uint8Array(1)));
  assert.throws(() => writeClip(c, new Uint8Array(c.n).fill(1)), /为空/);
});
test('retained positions match after motion at a non-audit time', () => {
  const file = writeClip(c, cut),
    out = readClip(file);
  const a = sample(c, 0.193),
    b = sample(out, 0.193);
  for (let i = 0, j = 0; i < c.n; i++)
    if (!cut[i]) for (let k = 0; k < 3; k++) assert.equal(a[3 * i + k], b[j++]);
});
test('SQD rejects untrusted sizes, padded payload, non-finite values and invalid covariance', () => {
  const factory = buildCloud();
  factory.put([0, 0, 0], 0xffffff, 0.3);
  const file = writeClip(factory.finish());
  for (const index of [0, 4, 8, 12]) {
    const x = file.slice();
    x[index] = 99;
    assert.throws(() => readClip(x));
  }
  for (const [i, v] of [
    [0, NaN],
    [1, Infinity],
    [2, 1e20],
    [3, -2],
    [6, 23],
    [9, 280],
    [12, -0.2],
    [13, 4.5],
    [14, 7],
    [16, 20],
  ]) {
    const x = file.slice();
    new DataView(x.buffer).setFloat32(16 + i * 4, v, true);
    assert.throws(() => readClip(x));
  }
  assert.throws(() => readClip(file.slice(0, -1)));
  assert.throws(() => readClip(Uint8Array.from([...file, 0])));
});
test('SQD independently rejects one changed byte in an otherwise valid retained record', () => {
  const file = writeClip(c, cut);
  file[16] ^= 1;
  assert.throws(() => verifyClip(c, cut, file), /不一致/);
});
test('ASCII RGB plus alpha is auto-framed, including a local single-point scene', () => {
  const a = readPLY(ascii([...rgb, 'uchar alpha'], '3.5 -2 11 12 41 255 127'));
  assert.equal(a.local, true);
  assert.equal(a.counts[9], 1);
  assert.deepEqual([...a.p.slice(9, 12)], [12, 41, 255]);
  assert.ok(Math.abs(a.p[12] - 127 / 255) < 1e-6);
  assert.deepEqual(fit(a).target, [3.5, -2, 11]);
  assert.ok(angles(a).every((p) => p.radius > 0));
  assert.equal(verifyPLY(a, null, 0, writePLY(a)).records, 1);
});
test('ASCII Gaussian imports DC coefficients, log axes, opacity logits and a scalar-first quaternion', () => {
  const a = readPLY(
    ascii(
      [...axes, ...dc, ...rot, ...scale, 'float opacity', 'float f_rest_0'],
      '1 2 3 0 0 0 1 0 0 0 0 1 -1 0 48'
    )
  );
  assert.equal(a.p[9], 127.5);
  assert.equal(a.p[12], 0.5);
  assert.equal(a.p[3], 1);
  assert.ok(Math.abs(a.p[4] - Math.exp(2)) < 1e-5);
});
test('binary scalar attributes can be reordered and operate from an unaligned buffer', () => {
  const h = Buffer.from(
    'ply\nformat binary_little_endian 1.0\nelement vertex 1\nproperty uchar green\nproperty double y\nproperty uchar red\nproperty float x\nproperty float z\nproperty uchar blue\nend_header\n'
  );
  const row = Buffer.alloc(19);
  row[0] = 180;
  row.writeDoubleLE(-2.5, 1);
  row[9] = 128;
  row.writeFloatLE(0.75, 10);
  row.writeFloatLE(24, 14);
  row[18] = 10;
  const b = Buffer.concat([Buffer.from([10]), h, row]).subarray(1);
  const a = readPLY(b);
  assert.deepEqual([...a.p.slice(0, 3)], [0.75, -2.5, 24]);
  assert.deepEqual([...a.p.slice(9, 12)], [128, 180, 10]);
});
test('exported PLY captures exactly one evaluated time, without hidden motion, source names or cut rows', () => {
  const bytes = writePLY(c, cut, 0.75);
  const copy = readPLY(bytes);
  assert.equal(copy.n, 111829);
  assert.equal(copy.local, true);
  assert.equal(verifyPLY(c, cut, 0.75, bytes).records, copy.n);
  assert.throws(() => verifyPLY(c, cut, 0.5, bytes), /坐标/);
  const header = new TextDecoder().decode(bytes.slice(0, 425)).split('end_header')[0];
  assert.doesNotMatch(header, /driver|label|layer|浮鲸/);
  assert.equal(copy.counts[9], copy.n);
  assert.throws(() => readPLY(bytes.slice(0, -1)));
});
test('reject non-vertex PLY, big-endian headers, duplicates, incomplete rotations, extra rows and unsafe coordinates', () => {
  const b = ascii(rgb, '0 0 0 1 2 3');
  for (const bytes of [
    Buffer.from('bad'),
    ascii(rgb, '0 0 0 1 2 3', 300001),
    ascii([...rgb, 'float x'], '0 0 0 1 2 3 0'),
    ascii([...rgb, 'list uchar int indices'], '0 0 0 1 2 3 0'),
    ascii([...rgb, 'float rot_0'], '0 0 0 1 2 3 0'),
    ascii(rgb, 'Inf 2 3 4 5 6'),
    ascii(rgb, '1e9 2 3 4 5 6'),
    ascii(rgb, '0 0 0 1 2 3\n0 0 0 1 2 3'),
    ascii(axes, '1 2 3'),
    Buffer.from(b.toString().replace('ascii', 'binary_big_endian')),
    Buffer.from(b.toString().replace('end_header', 'element face 10\nend_header')),
  ]) {
    assert.throws(() => readPLY(bytes));
  }
});
