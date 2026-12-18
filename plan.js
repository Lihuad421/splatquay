// A local review recipe contains selections and camera settings only. It
// belongs with the source; do not distribute it with the redacted asset.
import { check } from './space.js';
import { writeClip } from './tracks.js';
import { signature } from './receipt.js';
const between = (value, a, b) => Number.isFinite(value) && value >= a && value <= b;
function pose(p) {
  check(
    p &&
      between(p.yaw, -10000, 10000) &&
      between(p.pitch, -89, 89) &&
      between(p.radius, 1e-9, 1e11) &&
      between(p.fov, 15, 90) &&
      Array.isArray(p.target) &&
      p.target.length === 3 &&
      p.target.every((x) => between(x, -1e10, 1e10)),
    '方案镜头参数越界'
  );
  return { yaw: p.yaw, pitch: p.pitch, radius: p.radius, fov: p.fov, target: p.target.slice() };
}
function location(x) {
  check(x && between(x.time, 0, 1), '方案时刻无效');
  return { time: x.time, pose: pose(x.pose) };
}
function cameraMark(x) {
  check(Number.isInteger(x?.shot) && between(x.shot, 0, 5), '方案机位无效');
  return { ...location(x), shot: x.shot };
}
function cameras(out) {
  check(Array.isArray(out.marks) && out.marks.length <= 12, '镜头簿超限');
  return {
    current: cameraMark(out.current),
    marks: out.marks.map(cameraMark),
    anchor: { ...location(out.anchor), custom: !!out.anchor.custom },
  };
}
async function identity(c) {
  const hash = await signature(writeClip(c));
  check(hash, '浏览器无法计算源文件摘要，请使用安全上下文或 localhost');
  return hash;
}

export async function makePlan(source, mask, setup) {
  check(mask.length === source.n, '源场景与选区不一致');
  const runs = [];
  for (let i = 0; i < mask.length; ) {
    if (!mask[i]) {
      i++;
      continue;
    }
    const start = i;
    while (i < mask.length && mask[i]) i++;
    runs.push([start, i]);
  }
  const snapshot = cameras(setup);
  return {
    format: 'splatquay-plan/1',
    sourceSHA256: await identity(source),
    records: source.n,
    runs,
    ...snapshot,
  };
}
export async function openPlan(source, plan) {
  check(
    plan?.format === 'splatquay-plan/1' &&
      plan.records === source.n &&
      plan.sourceSHA256 === (await identity(source)),
    '源场景和方案不匹配，请核对原始版本'
  );
  check(Array.isArray(plan.runs) && plan.runs.length <= Math.ceil(source.n / 2), '选区区间超界');
  let stop = -1;
  const mask = new Uint8Array(source.n);
  for (const run of plan.runs) {
    check(
      Array.isArray(run) &&
        run.length === 2 &&
        run.every(Number.isInteger) &&
        run[0] > stop &&
        run[1] <= source.n &&
        run[0] < run[1],
      '选区需为有效且有序的半开区间'
    );
    stop = run[1];
    mask.fill(1, run[0], stop);
  }
  return { mask, ...cameras(plan) };
}
