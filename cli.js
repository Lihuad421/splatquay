import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { check, layers } from './space.js';
import { raster } from './raster.js';
import { encode } from './png.js';
import { groups, block, reference, numbers } from './cut.js';
import { prepare, sweep } from './review.js';
import { harbor } from './port.js';
import { MAX_BYTES, angles, readClip, writeClip, verifyClip } from './tracks.js';
import { readPLY, writePLY, verifyPLY } from './ply.js';
import { signature, verifyPair } from './receipt.js';
import { openPlan } from './plan.js';

const help = `SplatQuay — deployment workbench for local Gaussian point clouds
  node cli.js inspect [--in file.sqd]
  node cli.js render --view original --shot 1 --seconds 0 --width 1280 --out view.png
  node cli.js render --view flat --shot 5 --seconds 9 --cut 3 --out move.png
  node cli.js check --cut 3 --out report.json
  node cli.js release --cut 3 --out clip.sqd
  node cli.js release --cut 3,4 --seconds 9 --out frame.ply
  node cli.js verify --in clip.sqd --report report.json
  node cli.js render --in frame.ply --shot 3 --out imported.png

Inputs: demo (default), SQD1 or vertex PLY. In render choose original (default),
flat or removed. Shots 1..6. Time 0..12 seconds. Width 160..2400 in steps of 16.
For cuts use comma-separated layer numbers or --rows picks.json (a JSON array
of zero-based record indices). Or use --plan internal-plan.json to match the
editor's selection, time, custom viewpoint and reference mask.
Default cut is layer 3 on the bundled demo and
no rows on imported files. Use --cut none for an uncut geometry export.
Existing files are never replaced.`;
const [cmd, ...args] = process.argv.slice(2);
const opts = Object.create(null);
const schema = {
  inspect: 'in',
  render: 'in cut rows plan shot seconds width view out',
  check: 'in cut rows plan out',
  release: 'in cut rows plan out seconds',
  verify: 'in report',
};
function read(path, limit = MAX_BYTES) {
  check(path, '缺少输入文件路径');
  const f = statSync(path);
  check(f.isFile() && f.size <= limit, '文件格式或大小超界');
  return readFileSync(path);
}
const json = (path, limit) =>
  JSON.parse(
    read(path, limit)
      .toString('utf8')
      .replace(/^\uFEFF/, '')
  );
const print = (x) => console.log(JSON.stringify(x, null, 2));
function write(bytes) {
  check(opts.out, '请指定 --out');
  writeFileSync(opts.out, bytes, { flag: 'wx' });
  console.log('Saved', opts.out);
}
function source() {
  if (!opts.in) return harbor();
  const bytes = read(opts.in);
  if (/\.sqd$/i.test(opts.in)) return readClip(bytes);
  check(/\.ply$/i.test(opts.in), '输入需要 .sqd 或 .ply');
  return readPLY(bytes);
}
function selection(c) {
  check(!opts.rows || !opts.cut, '请只设置 --cut 和 --rows 之一');
  if (opts.rows) {
    const rows = json(opts.rows, 5 * 1024 * 1024);
    check(Array.isArray(rows) && rows.length <= c.n, '需要行号数组');
    const out = new Uint8Array(c.n);
    for (const i of rows) {
      check(Number.isInteger(i) && i >= 0 && i < c.n && !out[i], '行号越界或重复');
      out[i] = 1;
    }
    return out;
  }
  if (opts.cut === 'none' || (!opts.cut && opts.in)) return groups(c, []);
  const spec = opts.cut ?? '3';
  check(/^\d(,\d){0,9}$/.test(spec), '分组应为 0 到 9，用逗号分隔');
  const ids = spec.split(',').map(Number);
  check(new Set(ids).size === ids.length && ids.every((id) => c.counts[id] > 0), '存在重复或空分组');
  return groups(c, ids);
}
async function run() {
  if (!cmd || cmd === 'help' || cmd === '--help') {
    console.log(help);
    return;
  }
  check(Object.hasOwn(schema, cmd), '未知命令，请查看 --help');
  for (let i = 0; i < args.length; i += 2) {
    const k = args[i].slice(2);
    check(
      args[i].startsWith('--') &&
        schema[cmd].split(' ').includes(k) &&
        !Object.hasOwn(opts, k) &&
        args[i + 1],
      '参数无效 ' + args[i]
    );
    opts[k] = args[i + 1];
  }
  if (cmd === 'verify') return print(await verifyPair(read(opts.in), json(opts.report, 65536)));
  const c = source(),
    poses = angles(c);
  if (cmd === 'inspect')
    return print({
      records: c.n,
      layers: layers.map((name, id) => ({ name, id, records: c.counts[id] })).filter((x) => x.records),
      views: poses.map((o) => o.name),
    });
  check(!opts.plan || (!opts.cut && !opts.rows), '方案与行号或分组只能选择一种');
  const plan = opts.plan ? await openPlan(c, json(opts.plan, 5000000)) : null;
  const mask = plan?.mask ?? selection(c);
  const time = opts.seconds !== undefined ? Number(opts.seconds) / 12 : (plan?.current.time ?? 0);
  check(Number.isFinite(time) && time >= 0 && time <= 1, '时间为 0 到 12 秒');
  if (cmd === 'render') {
    const shot = Number(opts.shot ?? 1),
      width = Number(opts.width ?? 1280),
      view = opts.view ?? 'original';
    check(
      Number.isInteger(shot) && shot >= 1 && shot <= 6 && width >= 160 && width <= 2400 && width % 16 === 0,
      '检查镜头编号或宽度'
    );
    check(
      /\.png$/i.test(opts.out) && ['flat', 'removed', 'original'].includes(view),
      '需要 PNG 输出名和有效视图'
    );
    const pose = plan && !opts.shot ? plan.current.pose : poses[shot - 1];
    const pic = raster(c, {
      time,
      width,
      height: (width * 9) / 16,
      pose,
      cut: view === 'removed' ? mask : null,
    });
    if (view === 'flat')
      block(pic, reference(c, mask, plan?.anchor.pose ?? poses[0], plan?.anchor.time ?? 0));
    write(encode(pic));
    return;
  }
  if (cmd === 'check') {
    const review = prepare(c, mask, plan?.anchor);
    const r = sweep(c, review);
    r.sqdSHA256 = await signature(review.file);
    if (opts.out) {
      check(/\.json$/i.test(opts.out), '报告使用 .json 扩展名');
      write(JSON.stringify(r, null, 2) + '\n');
    }
    print({
      verified: r.verified,
      exposed: r.flat.exposed,
      observable: r.flat.observable,
      frames: r.frames.length,
      maxOutside: r.frames[r.flat.worst],
      sqdSHA256: r.sqdSHA256,
    });
    return;
  }
  const dynamic = /\.sqd$/i.test(opts.out);
  check(dynamic || /\.ply$/i.test(opts.out), '请指定 .sqd 或 .ply');
  check(!dynamic || opts.seconds === undefined, '动态文件不需要指定时间');
  if (!numbers(c, mask).total) console.warn('注意，本次保留全部点');
  const bytes = dynamic ? writeClip(c, mask) : writePLY(c, mask, time);
  const status = dynamic ? verifyClip(c, mask, bytes) : verifyPLY(c, mask, time, bytes);
  write(bytes);
  print({ ...status, sha256: await signature(bytes) });
}
run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
