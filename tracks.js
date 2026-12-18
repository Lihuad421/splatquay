import { N, MAX_POINTS, check, layers, seq, shots } from './space.js';

export const MAX_BYTES = 64 * 1024 * 1024;
export function empty(n, name, local = true) {
  check(Number.isInteger(n) && n > 0 && n <= MAX_POINTS, '点数应为 1 到 300,000');
  return { n, name, p: new Float32Array(n * N), counts: seq(layers.length, () => 0), local };
}
export function countKept({ n }, cut) {
  if (!cut) return n;
  check(cut instanceof Uint8Array && cut.length === n, '选区与场景不匹配');
  let k = 0;
  for (let i = 0; i < n; i++) if (!cut[i]) k++;
  check(k, '剔除后场景为空，请保留至少一个点');
  return k;
}
// SQD1 is a self-contained clip with an implicit 12 s loop, no row ids,
// selection, names, parents, thumbnail, notes or source file embedded.
const magic = 0x31445153;
export function writeClip(cloud, cut = null) {
  const kept = countKept(cloud, cut);
  const bytes = new Uint8Array(16 + 4 * N * kept);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, magic, true);
  view.setUint32(4, kept, true);
  view.setUint32(8, cloud.local ? 1 : 0, true);
  view.setUint32(12, N, true);
  let step = 16;
  for (let i = 0, j = 0; i < cloud.n; i++, j += N) {
    if (cut?.[i]) continue;
    for (let k = 0; k < N; k++, step += 4) view.setFloat32(step, cloud.p[j + k], true);
  }
  return bytes;
}

export function readClip(bytes, name = '动态片段') {
  check(bytes.length >= 16 && bytes.length <= MAX_BYTES, 'SQD 文件大小无效');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const n = view.getUint32(4, true);
  check(
    view.getUint32(0, true) === magic && view.getUint32(12, true) === N && view.getUint32(8, true) <= 1,
    '只接受 SQD1 场景'
  );
  check(16 + 4 * N * n === bytes.length, 'SQD 数据长度不匹配');
  const cloud = empty(n, name, view.getUint32(8, true) === 1);
  const { p, counts } = cloud;
  for (let i = 0; i < p.length; i++) p[i] = view.getFloat32(16 + i * 4, true);
  for (let j = 0; j < p.length; j += N) {
    for (let m = 0; m < N; m++)
      check(
        Number.isFinite(p[j + m]) && Math.abs(p[j + m]) <= (m >= 3 && m <= 8 ? 1e16 : 1e8),
        'SQD 坐标或属性无效'
      );
    const x = p[j + 3],
      y = p[j + 4],
      z = p[j + 5],
      a = p[j + 6],
      b = p[j + 7],
      c = p[j + 8];
    check(
      x > 0 &&
        y > 0 &&
        z > 0 &&
        a * a <= x * y * 1.00001 &&
        b * b <= x * z * 1.00001 &&
        c * c <= y * z * 1.00001 &&
        x * y * z + 2 * a * b * c - x * c * c - y * b * b - z * a * a >= -1e-5 * x * y * z,
      'SQD 协方差无效'
    );
    const g = p[j + 13],
      d = p[j + 14];
    check(
      Number.isInteger(g) &&
        g >= 0 &&
        g < counts.length &&
        Number.isInteger(d) &&
        d >= 0 &&
        d <= 6 &&
        ((d !== 1 && d !== 2) || Math.abs(p[j + 15]) <= 2),
      'SQD 分组或动作无效'
    );
    for (let k = 9; k < 12; k++) check(p[j + k] >= 0 && p[j + k] <= 255, 'SQD 颜色越界');
    check(p[j + 12] >= 0 && p[j + 12] <= 1 && p[j + 16] >= 0 && p[j + 16] <= 10, 'SQD 透明度或光照越界');
    counts[g]++;
  }
  return cloud;
}

// Read the candidate release through the untrusted-input path and inspect
// every surviving record, in order. This is relative to the selection only.
export function verifyClip(source, cut, bytes) {
  const n = countKept(source, cut);
  const copy = readClip(bytes);
  check(copy.n === n && source.local === copy.local, '场景类型或保留数量不符');
  let j = 0;
  for (let i = 0; i < source.n; i++) {
    if (cut?.[i]) continue;
    for (let k = 0; k < N; k++, j++)
      check(Object.is(copy.p[j], source.p[i * N + k]), '导出记录与保留清单不一致');
  }
  return { format: 'SQD1', records: copy.n, excluded: source.n - copy.n, fieldsCompared: j };
}
export function fit(cloud) {
  let a = Infinity,
    b = Infinity,
    c = Infinity,
    x = -Infinity,
    y = -Infinity,
    z = -Infinity;
  const p = cloud.p;
  for (let i = 0; i < p.length; i += N) {
    a = Math.min(a, p[i]);
    b = Math.min(b, p[i + 1]);
    c = Math.min(c, p[i + 2]);
    x = Math.max(x, p[i]);
    y = Math.max(y, p[i + 1]);
    z = Math.max(z, p[i + 2]);
  }
  const diagonal = Math.max(1e-5, Math.hypot(x - a, y - b, z - c), Math.sqrt(p[3] + p[4] + p[5]) * 6);
  return { target: [(x + a) / 2, (y + b) / 2, (z + c) / 2], radius: diagonal * 1.53, diagonal };
}
export function angles(cloud) {
  if (!cloud.local) return shots;
  const { target, radius } = fit(cloud);
  return [
    [0, 0, '正视'],
    [-34, 12, '左侧'],
    [45, -8, '右侧'],
    [20, 63, '俯视'],
    [102, 8, '轮廓'],
    [180, 0, '背面'],
  ].map(([yaw, pitch, name]) => ({ name, yaw, pitch, target, radius, fov: 40 }));
}
