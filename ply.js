import { check, clamp, N, MAX_POINTS } from './space.js';
import { sample } from './motion.js';
import { fromAxes, toAxes } from './covariance.js';
import { MAX_BYTES, empty, fit, countKept } from './tracks.js';
const C0 = 1 / Math.sqrt(4 * Math.PI);
const enc = new TextEncoder();
const types = {
  char: ['getInt8', 1],
  uchar: ['getUint8', 1],
  short: ['getInt16', 2],
  ushort: ['getUint16', 2],
  int: ['getInt32', 4],
  uint: ['getUint32', 4],
  float: ['getFloat32', 4],
  double: ['getFloat64', 8],
};
for (const [name, alias] of Object.entries({
  int8: 'char',
  uint8: 'uchar',
  int16: 'short',
  uint16: 'ushort',
  int32: 'int',
  uint32: 'uint',
  float32: 'float',
  float64: 'double',
}))
  types[name] = types[alias];
const xyz = ['x', 'y', 'z'],
  rgb = ['red', 'green', 'blue'],
  dc = ['f_dc_0', 'f_dc_1', 'f_dc_2'];
const scale = ['scale_0', 'scale_1', 'scale_2'],
  rot = ['rot_0', 'rot_1', 'rot_2', 'rot_3'];
const dec = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/;
function inspect(bytes) {
  check(bytes.length < MAX_BYTES + 1, '最大支持 64 MiB 文件');
  const header = new TextDecoder('ascii').decode(bytes.subarray(0, 65536));
  const m = /^end_header[ \t]*\r?\n/m.exec(header);
  check(m && /^[\t\r\n\x20-\x7e]+$/.test(header.slice(0, m.index)), 'PLY 文件头无效，需为 ASCII 编码');
  const lines = header
    .slice(0, m.index)
    .trim()
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter((x) => x && !/^(comment|obj_info)\b/.test(x));
  check(lines.shift() === 'ply', '需要 PLY 文件');
  const format = lines.shift();
  const ascii = format === 'format ascii 1.0';
  check(ascii || format === 'format binary_little_endian 1.0', '仅支持 ASCII 或小端二进制 PLY');
  const count = /^element\s+vertex\s+(\d+)$/.exec(lines.shift());
  check(count && Number(count[1]) > 0 && Number(count[1]) <= MAX_POINTS, '需要 1 到 300,000 个顶点');
  const n = Number(count[1]),
    keys = new Map();
  let stride = 0;
  for (const line of lines) {
    const v = /^property\s+(\w+)\s+([\w.-]+)$/.exec(line);
    check(v && Object.hasOwn(types, v[1]), '只接受标量顶点属性，请先移除网格面或列表');
    const [, type, key] = v;
    check(!keys.has(key) && keys.size < 192, '重复或过多的 PLY 属性');
    const [op, size] = types[type];
    keys.set(key, { op, offset: stride, index: keys.size });
    stride += size;
  }
  const has = (names) => names.every((x) => keys.has(x));
  const axes = has([...scale, ...rot]);
  check(axes || ![...scale, ...rot].some((x) => keys.has(x)), '高斯尺度与四元数不完整');
  check(has(xyz) && (has(rgb) || has(dc)), '缺少 xyz 坐标或 RGB / f_dc 颜色');
  const start = m.index + m[0].length;
  if (!ascii) check(bytes.length === start + stride * n, '二进制数据与声明的顶点数不符');
  return { n, keys, stride, start, ascii, axes, sh: has(dc) };
}

export function readPLY(bytes, name = '导入场景') {
  const { n, keys, stride, start, ascii, axes, sh } = inspect(bytes);
  const cloud = empty(n, name);
  const { p } = cloud;
  cloud.counts[9] = n;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const raw = ascii ? new TextDecoder().decode(bytes.subarray(start)) : '';
  const row = new Float64Array(keys.size);
  let pos = 0;
  const fields = [...keys.values()];
  function load(i) {
    if (!ascii) {
      let j = 0;
      for (const { op, offset } of fields) row[j++] = data[op](start + i * stride + offset, true);
    } else {
      let end = raw.indexOf('\n', pos);
      if (end === -1) end = raw.length;
      check(end - pos < 16384, 'PLY 文本行过长');
      const words = raw.slice(pos, end).trim().split(/\s+/);
      pos = end + 1;
      check(words.length === row.length, '顶点列数无效');
      for (let j = 0; j < row.length; j++) {
        check(words[j].length < 70 && dec.test(words[j]), '无效的 PLY 数值');
        row[j] = Number(words[j]);
      }
    }
    for (let j = 0; j < row.length; j++) check(Number.isFinite(row[j]), '顶点中存在非有限数');
  }
  const get = (k) => row[keys.get(k).index];
  for (let i = 0, j = 0; i < n; i++, j += N) {
    load(i);
    for (let k = 0; k < 3; k++) {
      const a = get(xyz[k]);
      check(Math.abs(a) <= 1e8, '点坐标超出范围');
      p[j + k] = a;
      p[j + 9 + k] = clamp(sh ? (get(dc[k]) * C0 + 0.5) * 255 : get(rgb[k]), 0, 255);
    }
    p[j + 12] = keys.has('opacity')
      ? 1 / (1 + Math.exp(-get('opacity')))
      : keys.has('alpha')
        ? clamp(get('alpha') / 255)
        : 0.938;
    p[j + 13] = 9;
    if (axes) {
      const s = scale.map((k) => Math.exp(clamp(get(k), -20, 18)));
      p.set(fromAxes(s, rot.map(get)), j + 3);
    }
  }
  if (ascii) check(!raw.slice(pos).trim(), '存在额外的文本行');
  if (!axes) {
    const r = fit(cloud).diagonal * clamp(0.485 / Math.sqrt(n), 0.00022, 0.024);
    for (let i = 3; i < p.length; i += N) p[i] = p[i + 1] = p[i + 2] = r * r;
  }
  return cloud;
}

const attrs = [...xyz, 'nx', 'ny', 'nz', ...dc, 'opacity', ...scale, ...rot];
export function writePLY(cloud, cut = null, time = 0) {
  const kept = countKept(cloud, cut);
  check(Number.isFinite(time) && time >= 0 && time <= 1, '相位超界');
  const header = enc.encode(
    [
      'ply',
      'format binary_little_endian 1.0',
      'comment SplatQuay SH0',
      'element vertex ' + kept,
      ...attrs.map((k) => 'property float ' + k),
      'end_header',
      '',
    ].join('\n')
  );
  const bytes = new Uint8Array(header.length + kept * attrs.length * 4);
  bytes.set(header);
  const view = new DataView(bytes.buffer);
  let offset = header.length;
  function write(x) {
    view.setFloat32(offset, x, true);
    offset += 4;
  }
  const world = sample(cloud, time);
  const { p } = cloud;
  for (let i = 0, j = 0; i < cloud.n; i++, j += N) {
    if (cut?.[i]) continue;
    for (let k = 0; k < 3; k++) write(world[i * 3 + k]);
    write(0);
    write(0);
    write(0);
    for (let k = 9; k < 12; k++) write((p[j + k] / 255 - 0.5) / C0);
    const a = clamp(p[j + 12], 1e-7, 1 - 1e-7);
    write(Math.log(a / (1 - a)));
    const axes = toAxes(p, j + 3);
    for (const x of axes.scale) write(Math.log(x));
    for (const r of axes.rot) write(r);
  }
  return bytes;
}
export function verifyPLY(cloud, cut, time, bytes) {
  const copy = readPLY(bytes);
  check(copy.n === countKept(cloud, cut), 'PLY 保留点数不匹配');
  const world = sample(cloud, time);
  let j = 0;
  for (let i = 0; i < cloud.n; i++) {
    if (cut?.[i]) continue;
    const off = i * N;
    for (let k = 0; k < 3; k++) check(copy.p[j + k] === world[i * 3 + k], 'PLY 坐标不符');
    const mag = Math.max(cloud.p[off + 3], cloud.p[off + 4], cloud.p[off + 5], 1e-15);
    for (let k = 3; k < 9; k++)
      check(Math.abs(copy.p[j + k] - cloud.p[off + k]) < mag * 1e-5 + 1e-16, 'PLY 形状误差超界');
    for (let k = 9; k <= 12; k++)
      check(Math.abs(copy.p[j + k] - cloud.p[off + k]) < 0.0001, 'PLY 颜色或透明度不符');
    j += N;
  }
  return { format: 'PLY-SH0', records: copy.n, excluded: cloud.n - copy.n, fieldsCompared: 13 * copy.n };
}
