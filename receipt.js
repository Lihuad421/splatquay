import { check, MAX_POINTS } from './space.js';
import { readClip } from './tracks.js';

export async function signature(bytes) {
  if (!globalThis.crypto?.subtle) return null;
  const sum = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(sum), (v) => v.toString(16).padStart(2, '0')).join('');
}

const integer = (v, l, h) => Number.isInteger(v) && v >= l && v <= h;
// Validate the report's structure and recompute all frame aggregates. This
// is a consistency check, not proof of who made a selection or signed a file.
export function validateReport(r) {
  check(
    r?.version === 'splatquay-review/1' && r.threshold === 12 && r.size?.[0] === 256 && r.size?.[1] === 144,
    '需要本工具生成的标准巡检报告'
  );
  check(
    typeof r.sqdSHA256 === 'string' && /^[a-f0-9]{64}$/.test(r.sqdSHA256),
    '报告没有可校验的 SHA-256 摘要'
  );
  const { verified: v, flat: f, frames } = r;
  check(
    v?.format === 'SQD1' &&
      integer(v.records, 1, MAX_POINTS) &&
      integer(v.excluded, 1, MAX_POINTS - v.records) &&
      v.fieldsCompared === v.records * 17 &&
      v.excluded === f?.retainedTargetRows,
    '报告点数不一致'
  );
  const rect = f.normalized;
  check(
    rect === null ||
      (Array.isArray(rect) &&
        rect.length === 4 &&
        rect.every((t) => Number.isFinite(t) && t >= 0 && t <= 1) &&
        rect[0] < rect[2] &&
        rect[1] < rect[3]),
    '参考遮罩坐标无效'
  );
  const area = rect
    ? (Math.ceil(256 * rect[2]) - Math.floor(256 * rect[0])) *
      (Math.ceil(144 * rect[3]) - Math.floor(144 * rect[1]))
    : 0;
  check(Array.isArray(frames) && frames.length === 24, '报告需要 24 帧');
  let exposed = 0,
    observable = 0,
    outside = 0,
    changed = 0,
    collateral = 0,
    worst = 0;
  for (const [i, row] of frames.entries()) {
    check(
      row?.shot === i >> 2 &&
        row.seconds === 3 * (i % 4) &&
        integer(row.changed, 0, 256 * 144) &&
        integer(row.outside, 0, Math.min(row.changed, 256 * 144 - area)) &&
        integer(row.collateral, 0, area) &&
        row.changed - row.outside + row.collateral === area,
      '帧记录不一致'
    );
    outside += row.outside;
    changed += row.changed;
    collateral += row.collateral;
    if (row.changed) observable++;
    if (row.outside) exposed++;
    if (row.outside > frames[worst].outside) worst = i;
  }
  check(
    f.exposed === exposed &&
      f.observable === observable &&
      f.outside === outside &&
      f.changed === changed &&
      f.collateral === collateral &&
      f.worst === worst,
    '报告汇总不一致'
  );
  return r;
}
export async function verifyPair(bytes, report) {
  validateReport(report);
  const sha = await signature(bytes);
  check(sha, '当前浏览器环境无法核对摘要');
  check(sha === report.sqdSHA256, '场景摘要与报告不匹配，请确认导出版本');
  const { n } = readClip(bytes);
  check(n === report.verified.records, '回读数量与报告不一致');
  return { matched: true, records: n, sqdSHA256: sha };
}
