import test from 'node:test';
import assert from 'node:assert/strict';
import { harbor } from './port.js';
import { groups } from './cut.js';
import { prepare, sweep, difference } from './review.js';
import { validateReport, signature, verifyPair } from './receipt.js';
import { writeClip } from './tracks.js';

const scene = harbor(),
  cut = groups(scene),
  pick = prepare(scene, cut);
const events = [],
  report = sweep(
    scene,
    pick,
    (i, n, f, pic) => {
      events.push([i, n, f.seconds, pic.pixels.length]);
    },
    256,
    true
  );
report.sqdSHA256 = await signature(pick.file);

test('complete audit covers six cameras × four times, in a reproducible order', () => {
  assert.equal(report.frames.length, 24);
  for (let i = 0; i < 24; i++) {
    assert.deepEqual(events[i], [i + 1, 24, (i % 4) * 3, 256 * 144 * 4]);
    assert.equal(report.frames[i].shot, i >> 2);
  }
  assert.equal(report.frames[0].outside, 0);
  assert.equal(report.flat.observable, 22);
  assert.equal(report.flat.exposed, 21);
  assert.equal(report.flat.worst, 19);
  assert.equal(report.verified.excluded, 555);
  assert.equal(report.verified.records, 111829);
  assert.ok(report.flat.collateral > 10000);
  assert.equal(
    report.flat.changed,
    report.frames.reduce((n, r) => n + r.changed, 0)
  );
});
test('one byte change fails SHA comparison, another valid revision also fails', async () => {
  const result = await verifyPair(pick.file, report);
  assert.ok(result.matched);
  assert.equal(result.records, 111829);
  const bad = pick.file.slice();
  bad[1199] ^= 1;
  await assert.rejects(verifyPair(bad, report), /不匹配/);
  await assert.rejects(verifyPair(writeClip(scene, groups(scene, [3, 4])), report), /不匹配/);
});
test('report inconsistent with its own frame totals, area, order, or schema cannot pass', () => {
  for (const mutate of [
    (r) => r.flat.outside++,
    (r) => (r.flat.worst = 0),
    (r) => r.verified.records++,
    (r) => r.frames.pop(),
    (r) => r.frames.reverse(),
    (r) => (r.frames[5].outside = -1),
    (r) => r.frames[2].collateral++,
    (r) => (r.threshold = 10),
    (r) => (r.sqdSHA256 = null),
    (r) => (r.flat.normalized = [1, 2, 3, 4]),
  ]) {
    const v = structuredClone(report);
    mutate(v);
    assert.throws(() => validateReport(v));
  }
});
test('block empty/all selections, and permit unseen reference with an explicit null rectangle', () => {
  assert.throws(() => prepare(scene, groups(scene, [])));
  assert.throws(() => prepare(scene, new Uint8Array(scene.n).fill(1)));
  const p = prepare(scene, cut, { pose: pick.poses[4], time: 0.25 });
  assert.equal(p.rect, null);
});
test('strict RGB threshold ignores alpha and counts occluded collateral separately', () => {
  const pic = (pixels) => ({ width: 4, height: 1, pixels: new Uint8ClampedArray(pixels) });
  const a = pic(new Array(16).fill(0)),
    b = pic([0, 0, 12, 255, 0, 13, 0, 1, 14, 0, 0, 0, 0, 0, 0, 255]);
  const result = difference(a, b, [0.5, 0, 1, 1], true);
  assert.equal(result.changed, 2);
  assert.equal(result.outside, 1);
  assert.equal(result.collateral, 1);
  assert.deepEqual([...result.overlay.slice(4, 7)], [255, 49, 126]);
  assert.deepEqual([...result.overlay.slice(8, 11)], [68, 246, 219]);
  assert.deepEqual([...result.overlay.slice(12, 15)], [255, 177, 38]);
});

import { makePlan, openPlan } from './plan.js';
import { hero, shots } from './space.js';
import { readClip } from './tracks.js';
test('internal recipe binds the source, arbitrary selection, anchor and camera book', async () => {
  const mask = cut.slice();
  mask[0] = 1;
  mask[4] = 1;
  mask[scene.n - 1] = 1;
  const setup = {
    current: { shot: 1, pose: shots[1], time: 0.31 },
    marks: [{ shot: 0, pose: hero, time: 0.45 }],
    anchor: { pose: shots[3], time: 0.5, custom: true },
  };
  const recipe = await makePlan(scene, mask, setup);
  const out = await openPlan(scene, JSON.parse(JSON.stringify(recipe)));
  assert.deepEqual(out.mask, mask);
  assert.equal(out.current.pose.yaw, shots[1].yaw);
  assert.equal(out.marks[0].time, 0.45);
  assert.equal(out.anchor.custom, true);
  assert.ok(recipe.runs.length <= 5);
  await assert.rejects(openPlan(pick.copy, recipe));
  const other = readClip(writeClip(scene));
  other.p[0] += 0.25;
  await assert.rejects(openPlan(other, recipe));
  for (const runs of [
    [[-1, 5]],
    [[0, 0]],
    [
      [1, 45],
      [4, 10],
    ],
    [[1, scene.n + 1]],
  ]) {
    await assert.rejects(openPlan(scene, { ...recipe, runs }));
  }
  await assert.rejects(
    openPlan(scene, { ...recipe, current: { ...setup.current, pose: { ...hero, pitch: 90 } } })
  );
});
