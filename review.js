import { check } from './space.js';
import { raster } from './raster.js';
import { angles, writeClip, verifyClip, readClip } from './tracks.js';
import { reference, boxPixels, numbers } from './cut.js';

export const phases = [0, 0.25, 0.5, 0.75],
  threshold = 12;
export function difference(before, after, rect, heat = false) {
  const { width: w, height: h, pixels: a } = before;
  const [l, t, r, b] = boxPixels(rect, w, h);
  const v = after.pixels;
  check(w === after.width && h === after.height && a.length === v.length, '比较尺寸不一致');
  let changed = 0,
    outside = 0,
    collateral = 0;
  const overlay = heat ? new Uint8ClampedArray(a) : null;
  for (let y = 0, j = 0; y < h; y++)
    for (let x = 0; x < w; x++, j += 4) {
      const covered = x >= l && y >= t && x < r && y < b;
      const diff = Math.max(
        Math.abs(a[j] - v[j]),
        Math.abs(a[j + 1] - v[j + 1]),
        Math.abs(a[j + 2] - v[j + 2])
      );
      const hit = diff > threshold;
      if (hit) changed++;
      if (!covered && hit) outside++;
      if (covered && !hit) collateral++;
      if (overlay) {
        if (hit || covered) {
          const rgb = hit ? (covered ? [68, 246, 219] : [255, 49, 126]) : [255, 177, 38];
          overlay[j] = rgb[0];
          overlay[j + 1] = rgb[1];
          overlay[j + 2] = rgb[2];
        } else {
          overlay[j] *= 0.32;
          overlay[j + 1] *= 0.32;
          overlay[j + 2] *= 0.38;
        }
      }
    }
  return { changed, outside, collateral, overlay };
}
export function pair(cloud, copy, options, rect, heat = false) {
  const base = raster(cloud, options);
  const released = raster(copy, options);
  const { overlay, ...result } = difference(base, released, rect, heat);
  return heat ? { ...result, pixels: overlay, width: base.width, height: base.height } : result;
}
export function prepare(cloud, cut, anchor) {
  const stats = numbers(cloud, cut);
  check(stats.total, '请先选中目标');
  const file = writeClip(cloud, cut);
  const verified = verifyClip(cloud, cut, file);
  const poses = angles(cloud);
  const binding = anchor || { pose: poses[0], time: 0 };
  const rect = reference(cloud, cut, binding.pose, binding.time);
  return { file, verified, stats, poses, rect, copy: readClip(file), binding };
}
// A paired intervention. Compare the source and a freshly decoded clip at
// identical poses, time, display settings and 16:9 raster resolution.
export function sweep(cloud, prepared, listener = () => {}, width = 256, images = false) {
  const { verified, poses, rect, copy, binding } = prepared;
  const height = (width * 9) / 16;
  const frames = [];
  let worst = 0,
    exposed = 0,
    observable = 0,
    changed = 0,
    outside = 0,
    collateral = 0;
  for (let i = 0; i < poses.length; i++) {
    for (const time of phases) {
      const {
        pixels,
        width: w,
        height: h,
        ...result
      } = pair(cloud, copy, { time, pose: poses[i], width, height }, rect, images);
      const f = { shot: i, seconds: time * 12, ...result };
      frames.push(f);
      if (f.outside > frames[worst].outside) worst = frames.length - 1;
      if (f.changed) observable++;
      if (f.outside) exposed++;
      changed += f.changed;
      outside += f.outside;
      collateral += f.collateral;
      listener(
        frames.length,
        poses.length * phases.length,
        f,
        images ? { pixels, width: w, height: h } : null
      );
    }
  }
  return {
    version: 'splatquay-review/1',
    size: [width, height],
    threshold,
    verified,
    flat: {
      anchor: binding,
      normalized: rect,
      retainedTargetRows: verified.excluded,
      exposed,
      observable,
      changed,
      outside,
      collateral,
      worst,
    },
    frames,
    scope:
      'Paired visual difference at sampled poses only. SQD records checked only against the supplied selection. No semantic or legal clearance.',
  };
}
