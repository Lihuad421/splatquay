import { camera, clamp, orbit, add } from './space.js';
import { angles, MAX_BYTES } from './tracks.js';
import { bindProjection, bounds, groups, reference, numbers, dab, Stack } from './cut.js';
import { job, pictures, display, dimensions, settings, painter, writePNG, download } from './paint.js';
import { icon } from './glyphs.js';
import { makePlan, openPlan } from './plan.js';
import {
  $,
  esc,
  format,
  shell,
  layerTable,
  lookTable,
  reviewTable,
  reportContent,
  guide,
  library,
  release,
  heatView,
  book,
  btn,
} from './panels.js';

const app = $('app'),
  dlg = $('dialog'),
  file = $('openFile');
app.innerHTML = shell();
const stage = $('stage'),
  panel = $('panel');
const defaults = { method: 'splat', brightness: 100, glow: 79, size: 100 };
const ui = {
  ...defaults,
  tool: 'orbit',
  tab: 'layers',
  mode: 'original',
  compare: false,
  split: 50,
  time: 0,
  shot: 0,
  speed: 1,
  auto: true,
  cycle: true,
  playing: false,
  aspect: false,
  through: false,
  radius: 32,
  expanded: false,
  marks: [],
};
let source, poses, stack, stats, renderer, cancelPictures;
let base,
  anchor,
  rect,
  projected,
  fineTimer,
  toastTimer,
  clock = 0,
  raf = 0;
let importing = false,
  saving = false,
  modalName = '',
  lastError = '';
let inspecting = null,
  review = { report: null, done: null, error: null },
  heat = [];
const each = (sel, fn) => document.querySelectorAll(sel).forEach(fn);
const action = (k) => document.querySelector(`[data-a="${k}"]`);
const setPressed = (k, value) =>
  each(`[data-a="${k}"]`, (b) =>
    b.setAttribute('aria-pressed', typeof value === 'boolean' ? value : b.dataset.v === value)
  );
const disable = (k, off) => each(`[data-a="${k}"]`, (b) => (b.disabled = off));
function show(message) {
  if (dlg.open) {
    let status = dlg.querySelector('.dialog-error');
    if (!status) {
      status = document.createElement('div');
      status.className = 'dialog-error';
      dlg.querySelector('.pad')?.prepend(status);
    }
    status.textContent = message;
    dlg.scrollTop = 0;
    return;
  }
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3400);
}
function fill(input) {
  const n = (input.value - input.min) / (input.max - input.min);
  input.style.setProperty('--amount', n * 100 + '%');
}
function markAxis(pose) {
  const c = camera(pose, 10, 10);
  const axes = [0, 1, 2].sort((a, b) => c.forward[b] - c.forward[a]);
  for (const i of axes) {
    let x = c.right[i] * 26,
      y = -c.up[i] * 26;
    const z = Math.hypot(x, y);
    if (z < 10) {
      x += z === 0 ? -12 : Math.sign(x || -1) * (11 - z * 0.8);
      y += 14 - z;
    }
    const g = $('axis' + i);
    g.querySelector('path').setAttribute('d', `M0 0 L${x} ${y}`);
    g.querySelector('g').setAttribute('transform', `translate(${x} ${y})`);
    $('axis').insertBefore(g, $('axis').lastElementChild);
  }
}
function poseNow() {
  return ui.playing && ui.auto ? orbit(ui.time, base) : base;
}
function snapUI() {
  if (!source) return;
  $('filename').textContent = source.name;
  $('fileButton').title = source.name + ' · 打开项目';
  disable('undo', !stack.past.length);
  disable('redo', !stack.future.length);
  setPressed('mode', ui.compare ? 'compare' : ui.mode);
  setPressed('tool', ui.tool);
  setPressed('tab', ui.tab);
  setPressed('cycle', ui.cycle);
  setPressed('animate', ui.auto);
  setPressed('guideView', ui.aspect);
  setPressed('compare', ui.compare);
  setPressed('through', ui.through);
  setPressed('tint', !ui.compare && ui.mode === 'tint');
  setPressed('type', ui.method);
  setPressed('shot', String(ui.shot));
  each('[data-a=workspace]', (b) =>
    b.classList.toggle('active', b.dataset.v === (ui.tab === 'review' ? 'audit' : 'edit'))
  );
  stage.dataset.tool = ui.tool;
  const painting = ['brush', 'eraser'].includes(ui.tool);
  $('brushTools').hidden = !painting;
  if (!painting) $('cursor').hidden = true;
  $('size').value = ui.radius;
  fill($('size'));
  $('sizeNumber').textContent = ui.radius + ' px';
  $('separator').hidden = !ui.compare;
  if (!ui.compare) $('second').hidden = true;
  const note = ui.compare
    ? '左侧原景  ·  右侧剔除'
    : ui.mode === 'flat' && !rect
      ? '参考机位看不到选区'
      : ui.mode === 'tint'
        ? '粉色为已选中的点'
        : '';
  $('notice').hidden = !note;
  $('notice').textContent = note;
  action('speed').textContent = ui.speed + '×';
  action('play').innerHTML = icon(ui.playing ? 'pause' : 'play', 16);
  action('play').setAttribute('aria-pressed', ui.playing);
  app.classList.toggle('running', ui.playing);
  document.body.classList.toggle('expanded', ui.expanded);
  action('expand').innerHTML = icon(ui.expanded ? 'small' : 'frame');
  stage.classList.toggle('aspect', ui.aspect);
  syncTime();
}
function syncTime() {
  const t = Math.floor(ui.time * 120 + 1e-5);
  $('timecode').textContent = '00:' + String(Math.floor(t / 10)).padStart(2, '0') + '.' + (t % 10);
  $('seek').value = Math.round(ui.time * 1200);
  $('fill').style.width = ui.time * 100 + '%';
  $('scaleView').textContent = Math.round((100 * poses[ui.shot].radius) / poseNow().radius) + '%';
}
function paintPanel() {
  panel.innerHTML =
    ui.tab === 'layers'
      ? layerTable(source)
      : ui.tab === 'look'
        ? lookTable(ui, source.local)
        : reviewTable();
  if (ui.tab === 'look') {
    document.querySelectorAll('input[data-field]').forEach(fill);
    setPressed('type', ui.method);
  }
  reflect();
}
function reflect() {
  if (ui.tab === 'layers') {
    $('total').textContent = format(stats.total);
    each('.layer', (b) => {
      const i = +b.dataset.v,
        n = stats.bins[i];
      b.setAttribute('aria-checked', n === 0 ? 'false' : n === source.counts[i] ? 'true' : 'mixed');
      b.title = `选中 ${format(n)} / ${format(source.counts[i])} 点`;
    });
    $('remaining').textContent = format(source.n - stats.total);
    const r = ((source.n - stats.total) * 100) / source.n;
    $('ratio').textContent = r > 99.99 && r < 100 ? '>99.99%' : Number(r.toFixed(2)) + '%';
    $('excluded').textContent = format(stats.total);
    $('bar').style.width = r + '%';
    disable('clear', !stats.total);
    disable('review', !stats.total || stats.total === source.n);
  } else if (ui.tab === 'look') {
    $('anchorText').textContent =
      (anchor.custom ? '自定机位' : '默认机位') +
      ' · ' +
      (anchor.time * 12).toFixed(1) +
      ' 秒。' +
      (rect ? '遮罩固定在该画面的选区外框。' : '此机位看不到选区，请调整或先选取目标。');
  } else {
    $('details').innerHTML = reportContent(review);
    $('reportButtons').innerHTML = review.report
      ? btn('save', 'file', '下载巡检报告', 'outline full', '下载巡检报告', 'json', 16)
      : '';
    const b = panel.querySelector('[data-a=review]');
    b.innerHTML = inspecting
      ? icon('close', 18) + '取消巡检'
      : icon('scan', 18) + (review.report ? '重新巡检' : '开始巡检');
    b.disabled = !inspecting && (!stats.total || stats.total === source.n);
    if (!stats.total || stats.total === source.n)
      $('details').textContent = !stats.total
        ? '请先在图层页选中目标，也可以使用画笔。'
        : '请保留至少一个点。';
  }
}
function tab(value, scroll = false) {
  ui.tab = value;
  paintPanel();
  snapUI();
  if (scroll && innerWidth <= 900) document.querySelector('aside').scrollIntoView({ block: 'start' });
}

function box(el, normalized) {
  el.hidden = !normalized;
  if (!normalized) return;
  const [l, t, r, b] = normalized;
  Object.assign(el.style, {
    left: l * 100 + '%',
    top: t * 100 + '%',
    width: (r - l) * 100 + '%',
    height: (b - t) * 100 + '%',
  });
}
function splitCompare(value) {
  ui.split = clamp(value, 2, 98);
  $('split').value = ui.split;
  $('separator').style.left = ui.split + '%';
  $('second').style.clipPath = `inset(0 0 0 ${ui.split}%)`;
}
function projection(options) {
  return bindProjection(source, options.pose, options.time, stage.clientWidth, stage.clientHeight);
}
function present(first, second, request) {
  display($('image'), first.pic);
  if (second) display($('second'), second.pic);
  $('second').hidden = !second;
  $('separator').hidden = !second;
  if (second) splitCompare(ui.split);
  box($('flat'), request.rect);
  $('bracket').hidden = true;
  $('visible').textContent = format(first.pic.visible);
  $('infoLine').title = '可见投影 · ' + Math.round(first.ms) + ' ms';
  $('modeLabel').textContent = first.mode;
  $('drawing').hidden = true;
  markAxis(request.options.pose);
  projected = null;
  if (!request.fast && !second && stats.total && ui.mode === 'original') {
    try {
      projected = projection(request.options);
      const region = bounds(projected, stack.mask, 5);
      if (region && (region[2] - region[0]) * (region[3] - region[1]) < 0.28) box($('bracket'), region);
    } catch {
      projected = null;
    }
  }
  lastError = '';
}
function fail(message, fast) {
  if (fast && ui.playing) stop(false);
  $('drawing').hidden = true;
  if (lastError !== message) {
    lastError = message;
    show(message);
  }
}
function redraw(fast = false) {
  if (!renderer || !stage.clientWidth || !stage.clientHeight) return;
  fast = fast || ui.playing;
  clearTimeout(fineTimer);
  projected = null;
  const w = stage.clientWidth,
    h = stage.clientHeight;
  const ratio = Math.min(1.5, Math.max(1, devicePixelRatio || 1));
  const dim = fast
    ? dimensions(w, h, 850, 525)
    : dimensions(w, h, Math.min(1490, w * ratio), Math.min(920, h * ratio));
  const params = settings(ui, stack.mask, poseNow(), ui.time, dim);
  renderer.draw(
    params,
    fast,
    ui.compare ? stack.mask : null,
    !ui.compare && ui.mode === 'flat' ? rect : null
  );
  if (!fast) $('drawing').hidden = false;
  else if (!ui.playing) fineTimer = setTimeout(() => redraw(false), 145);
  syncTime();
}
function clearReview() {
  if (inspecting) {
    const pending = inspecting;
    inspecting = null;
    pending.cancel();
  }
  heat = [];
  review = { report: null, done: null, error: null };
}
function selected() {
  stats = numbers(source, stack.mask);
  rect = stats.total ? reference(source, stack.mask, anchor.pose, anchor.time) : null;
  clearReview();
  reflect();
  snapUI();
  redraw();
}
function replace(next) {
  if (stack.set(next)) selected();
}
async function openScene(f) {
  if (importing || saving) return;
  if (f && (f.size > MAX_BYTES || !/\.(ply|sqd)$/i.test(f.name))) {
    show('需要 64 MiB 以内的 PLY 或 SQD 文件');
    return;
  }
  importing = true;
  try {
    stop(false);
    const bytes = f ? new Uint8Array(await f.arrayBuffer()) : null;
    const result = await job({ type: 'open', bytes, name: f?.name }, null, bytes ? [bytes.buffer] : [])
      .result;
    const next = result.source;
    const cams = angles(next),
      mask = groups(next);
    const newAnchor = { pose: cams[0], time: 0 };
    const region = reference(next, mask, newAnchor.pose, 0);
    renderer?.end();
    cancelPictures?.();
    clearReview();
    dlg.close();
    source = next;
    poses = cams;
    stack = new Stack(mask);
    base = poses[0];
    anchor = newAnchor;
    rect = region;
    stats = numbers(source, mask);
    Object.assign(ui, defaults, {
      shot: 0,
      time: 0,
      playing: false,
      mode: 'original',
      compare: false,
      tool: 'orbit',
      auto: true,
      marks: [],
      tab: 'layers',
      aspect: false,
    });
    $('flat').hidden = true;
    $('bracket').hidden = true;
    renderer = painter(source, present, fail);
    for (let i = 0; i < 6; i++) {
      const t = $('thumb' + i);
      t.width = 224;
      t.parentElement.querySelector('span').textContent = poses[i].name;
      t.parentElement.setAttribute('aria-label', '机位 ' + (i + 1) + ' ' + poses[i].name);
    }
    cancelPictures = pictures(source, ({ i, pic }) => display($('thumb' + i), pic), show);
    paintPanel();
    snapUI();
    redraw();
    if (f) show('已在本地打开 ' + format(source.n) + ' 个点');
  } catch (e) {
    show(e.message);
    if (!source) panel.innerHTML = `<p class="hint">${esc(e.message)}</p>`;
  } finally {
    importing = false;
  }
}
function tick(now) {
  if (!ui.playing) return;
  const delta = ((now - clock) * ui.speed) / 12000;
  clock = now;
  ui.time += delta;
  if (ui.time >= 1) {
    if (ui.cycle) ui.time %= 1;
    else {
      ui.time = 1;
      stop();
      return;
    }
  }
  redraw(true);
  raf = requestAnimationFrame(tick);
}
function stop(refresh = true) {
  if (!ui.playing) return;
  cancelAnimationFrame(raf);
  base = poseNow();
  ui.playing = false;
  snapUI();
  if (refresh) redraw();
}
function play() {
  if (ui.playing) {
    stop();
    return;
  }
  if (ui.time >= 1) ui.time = 0;
  if (ui.auto) base = undoOrbit(base, ui.time);
  ui.playing = true;
  clock = performance.now();
  snapUI();
  raf = requestAnimationFrame(tick);
}
function undoOrbit(p, t) {
  const delta = orbit(t, { ...p, radius: 1, yaw: 0, pitch: 0 });
  return { ...p, yaw: p.yaw - delta.yaw, pitch: p.pitch - delta.pitch, radius: p.radius / delta.radius };
}
function shot(i, time = ui.time) {
  stop(false);
  ui.shot = (i + 6) % 6;
  base = poses[ui.shot];
  ui.time = time;
  snapUI();
  redraw();
}
function zoom(scale, fast = false) {
  stop(false);
  const r = poses[ui.shot].radius;
  base = { ...base, radius: clamp(base.radius * scale, r * 0.23, r * 3.4) };
  redraw(fast);
}
function chooseTool(t) {
  if (t === 'focus') {
    shot(ui.shot);
    return;
  }
  ui.tool = t;
  if (t === 'brush' || t === 'eraser') {
    stop(false);
    ui.mode = 'tint';
    ui.compare = false;
    redraw();
  }
  snapUI();
}
function chooseMode(m) {
  ui.compare = false;
  ui.mode = m;
  if (ui.tool === 'brush' || ui.tool === 'eraser') ui.tool = 'orbit';
  if (!stats.total && m !== 'original') show('先在图层里选择目标，或用画笔标出要剔除的点');
  snapUI();
  redraw();
}

async function runReview() {
  dlg.close();
  stop();
  ui.expanded = false;
  if (inspecting) {
    clearReview();
    tab('review', true);
    return;
  }
  if (!stats.total || stats.total === source.n) {
    tab('review', true);
    return;
  }
  clearReview();
  review.done = 0;
  const pending = job({ type: 'inspect', source, cut: stack.mask, anchor }, ({ done, pic }) => {
    if (inspecting !== pending) return;
    heat[done - 1] = pic;
    review.done = done;
    if (ui.tab === 'review') reflect();
  });
  inspecting = pending;
  tab('review', true);
  try {
    const { report } = await pending.result;
    if (inspecting !== pending) return;
    review = { report, done: 24, error: null };
    show(`回读吻合 · 24 帧中有 ${report.flat.exposed} 帧在遮罩外出现变化`);
  } catch (e) {
    if (inspecting !== pending) return;
    review.error = e.message;
  } finally {
    if (inspecting === pending) {
      inspecting = null;
      reflect();
    }
  }
}
async function save(format) {
  if (saving || importing) return;
  stop();
  if (format === 'json') {
    if (review.report) {
      download(
        'splatquay-review.json',
        new Blob([JSON.stringify(review.report, null, 2)], { type: 'application/json' })
      );
      if (dlg.open && $('receipt')) $('receipt').textContent = '已生成 24 帧巡检报告 JSON';
      else show('已生成 24 帧巡检报告 JSON');
    }
    return;
  }
  saving = true;
  const status = (t) => {
    if (dlg.open && modalName === 'export' && $('receipt')) {
      $('receipt').textContent = t;
      $('receipt').scrollIntoView({ block: 'nearest' });
    } else show(t);
  };
  try {
    const dim = dimensions(stage.clientWidth, stage.clientHeight, 1920, 1280);
    const options = settings(ui, stack.mask, base, ui.time, dim);
    status(format === 'png' ? '正在精绘图片…' : '正在生成文件并回读比对…');
    const expected = review.report?.sqdSHA256;
    const r = await job({
      type: 'export',
      source,
      cut: stack.mask,
      options,
      format,
      rect: !ui.compare && ui.mode === 'flat' ? rect : null,
      split: ui.compare ? ui.split : null,
    }).result;
    if (format === 'png') {
      const file = await writePNG(r.pic);
      download('splatquay-frame.png', file);
      status(`已生成 ${dim.width} × ${dim.height} PNG`);
    } else {
      if (format === 'sqd' && expected && r.sha && expected !== r.sha) throw Error('摘要与本次巡检不符');
      download('splatquay-release.' + format, new Blob([r.bytes], { type: 'application/octet-stream' }));
      status(
        '已回读 ' + formatNumber(r.verified.records) + ' 个保留点' + (r.sha ? ' · SHA-256 ' + r.sha : '')
      );
    }
  } catch (e) {
    status(e.message);
  } finally {
    saving = false;
  }
}
const formatNumber = format;
function popup(k, html) {
  stop();
  dlg.innerHTML = html;
  modalName = k;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
function remember() {
  if (ui.marks.length === 12) {
    show('镜头簿已满，请先移除不用的镜头');
    return;
  }
  ui.marks.push({ pose: poseNow(), shot: ui.shot, time: ui.time });
  if (dlg.open) popup('book', book(ui.marks));
  else show('已存入镜头簿 · 镜头 ' + ui.marks.length);
}
async function savePlan() {
  try {
    const setup = { current: { pose: poseNow(), shot: ui.shot, time: ui.time }, marks: ui.marks, anchor };
    const plan = await makePlan(source, stack.mask, setup);
    download(
      'splatquay-internal-plan.json',
      new Blob([JSON.stringify(plan)], { type: 'application/json' })
    );
  } catch (e) {
    show(e.message);
  }
}
function execute(k, v = '') {
  if (k === 'close') {
    dlg.close();
    return;
  }
  if (!source || importing) return;
  switch (k) {
    case 'workspace':
      tab(v === 'audit' ? 'review' : 'layers');
      break;
    case 'tab':
      tab(v);
      break;
    case 'undo':
    case 'redo':
      if (stack.step(k === 'undo')) selected();
      break;
    case 'guide':
      popup(k, guide());
      break;
    case 'library':
      popup(k, library(source));
      break;
    case 'harbor':
      openScene();
      break;
    case 'choose':
      file.click();
      break;
    case 'checkPair':
      $('checkPair').click();
      break;
    case 'capture':
      save('png');
      break;
    case 'export':
      popup(k, release(ui, stats, review.report));
      break;
    case 'save':
      save(v);
      break;
    case 'review':
      runReview();
      break;
    case 'heat':
      if (!review.report) break;
      popup(k, heatView(review.report, +v, poses));
      display($('heatmap'), heat[+v]);
      break;
    case 'jump': {
      const f = review.report.frames[+v];
      dlg.close();
      Object.assign(ui, {
        ...defaults,
        glow: 62,
        aspect: true,
        tool: 'orbit',
        compare: false,
        mode: 'flat',
      });
      shot(f.shot, f.seconds / 12);
      if (innerWidth <= 900) $('monitor').scrollIntoView({ block: 'start' });
      break;
    }
    case 'try':
      dlg.close();
      ui.aspect = true;
      ui.auto = true;
      chooseMode('flat');
      shot(0, 0);
      play();
      break;
    case 'tool':
      chooseTool(v);
      break;
    case 'mode':
      chooseMode(v);
      break;
    case 'tint':
      chooseMode(ui.mode === 'tint' && !ui.compare ? 'original' : 'tint');
      break;
    case 'compare':
      ui.compare = !ui.compare;
      ui.mode = 'original';
      ui.tool = 'orbit';
      snapUI();
      redraw();
      break;
    case 'through':
      ui.through = !ui.through;
      snapUI();
      break;
    case 'guideView':
      ui.aspect = !ui.aspect;
      snapUI();
      redraw();
      break;
    case 'expand':
      ui.expanded = !ui.expanded;
      snapUI();
      redraw();
      break;
    case 'zoom':
      zoom(v === 'in' ? 0.84 : 1 / 0.84);
      break;
    case 'resetZoom':
      base = { ...base, radius: poses[ui.shot].radius };
      redraw();
      break;
    case 'select': {
      const i = +v,
        next = stack.mask.slice(),
        target = +(stats.bins[i] !== source.counts[i]);
      const selectedGroup = groups(source, [i]);
      for (let q = 0; q < next.length; q++) if (selectedGroup[q]) next[q] = target;
      replace(next);
      break;
    }
    case 'clear':
      replace(new Uint8Array(source.n));
      break;
    case 'type':
      ui.method = v;
      setPressed('type', v);
      redraw();
      break;
    case 'anchor':
    case 'unanchor': {
      stop(false);
      const next =
        k === 'anchor' ? { pose: base, time: ui.time, custom: true } : { pose: poses[0], time: 0 };
      const region = reference(source, stack.mask, next.pose, next.time);
      if (!region && k === 'anchor') {
        show('当前镜头没有选中的可见点');
        redraw();
        break;
      }
      rect = region;
      anchor = next;
      clearReview();
      reflect();
      chooseMode('flat');
      break;
    }
    case 'default':
      Object.assign(ui, defaults);
      paintPanel();
      redraw();
      break;
    case 'remember':
      remember();
      break;
    case 'showMarks':
      popup('book', book(ui.marks));
      break;
    case 'plan':
      savePlan();
      break;
    case 'restore':
      $('planFile').click();
      break;
    case 'forget':
      ui.marks.splice(+v, 1);
      popup('book', book(ui.marks));
      break;
    case 'recall': {
      const m = ui.marks[+v];
      base = m.pose;
      ui.time = m.time;
      ui.shot = m.shot;
      dlg.close();
      snapUI();
      redraw();
      break;
    }
    case 'play':
      play();
      break;
    case 'shot':
      shot(+v);
      break;
    case 'step':
      shot(ui.shot + (v === 'next' ? 1 : -1));
      break;
    case 'cycle':
      ui.cycle = !ui.cycle;
      snapUI();
      break;
    case 'animate': {
      const pose = poseNow();
      ui.auto = !ui.auto;
      base = ui.playing && ui.auto ? undoOrbit(pose, ui.time) : pose;
      snapUI();
      break;
    }
    case 'speed':
      ui.speed = ui.speed === 1 ? 1.5 : ui.speed === 1.5 ? 2 : ui.speed === 2 ? 0.5 : 1;
      snapUI();
      break;
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  try {
    execute(b.dataset.a, b.dataset.v);
  } catch (error) {
    show(error.message);
  }
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (!source) return;
  if (el.id === 'seek') {
    const t = el.valueAsNumber;
    stop(false);
    ui.time = t / 1200;
    redraw(true);
    return;
  }
  if (el.id === 'size') {
    ui.radius = el.valueAsNumber;
    $('sizeNumber').textContent = ui.radius + ' px';
    fill(el);
    return;
  }
  const prop = el.dataset.field;
  if (prop) {
    ui[prop] = el.valueAsNumber;
    $('out-' + prop).textContent = el.value + '%';
    fill(el);
    redraw(true);
  }
});
document.addEventListener('keydown', (e) => {
  if (!source || dlg.open || importing || e.altKey) return;
  const key = e.key.toLowerCase(),
    mod = e.ctrlKey || e.metaKey;
  if (mod) {
    if (key === 'z' || key === 'y') {
      e.preventDefault();
      execute(key === 'y' || e.shiftKey ? 'redo' : 'undo');
    }
    return;
  }
  if (
    e.target.tagName === 'INPUT' &&
    ['arrowright', 'arrowleft', 'arrowup', 'arrowdown', 'home', 'end'].includes(key)
  )
    return;
  if (e.repeat && [' ', 't', 'c', 'z'].includes(key)) return;
  const tools = { v: 'orbit', h: 'hand', b: 'brush', e: 'eraser', f: 'focus' };
  if (Object.hasOwn(tools, key)) execute('tool', tools[key]);
  else if (/^[1-6]$/.test(key)) execute('shot', String(+key - 1));
  else if (key === ' ') {
    e.preventDefault();
    play();
  } else if (key === '?') execute('guide');
  else if (key === 'escape' && ui.expanded) execute('expand');
  else if (key === 'z' || key === 'c' || key === 't')
    execute({ z: 'expand', c: 'compare', t: 'tint' }[key]);
});
file.addEventListener('change', () => {
  const f = file.files[0];
  file.value = '';
  if (f) openScene(f);
});
$('planFile').addEventListener('change', async (e) => {
  const data = e.target.files[0];
  e.target.value = '';
  if (!data) return;
  const initial = source;
  try {
    if (data.size > 5000000) throw Error('方案不能超过 5 MB');
    let plan;
    try {
      plan = JSON.parse((await data.text()).replace(/^\uFEFF/, ''));
    } catch {
      throw Error('请选择有效的编辑方案 JSON');
    }
    const next = await openPlan(initial, plan);
    if (source !== initial || !dlg.open || modalName !== 'book') return;
    // Validate both projections before replacing the active review.
    reference(initial, next.mask, next.anchor.pose, next.anchor.time);
    reference(initial, next.mask, next.current.pose, next.current.time);
    stack.set(next.mask);
    base = next.current.pose;
    anchor = next.anchor;
    Object.assign(ui, {
      shot: next.current.shot,
      time: next.current.time,
      marks: next.marks,
      mode: 'original',
      compare: false,
      tool: 'orbit',
    });
    dlg.close();
    selected();
    show('已恢复选区和 ' + ui.marks.length + ' 个镜头，请重新巡检');
  } catch (err) {
    show(err.message);
  }
});
$('checkPair').addEventListener('change', async (e) => {
  const items = Array.from(e.target.files);
  e.target.value = '';
  const clip = items.find((x) => /\.sqd$/i.test(x.name)),
    json = items.find((x) => /\.json$/i.test(x.name));
  const feedback = $('receipt');
  if (!feedback) return;
  try {
    if (!(items.length === 2 && clip && json && json.size <= 65536 && clip.size <= MAX_BYTES))
      throw Error('请同时选取一份 SQD 和一份巡检 JSON');
    feedback.textContent = '正在核对…';
    const bytes = new Uint8Array(await clip.arrayBuffer());
    let report;
    try {
      report = JSON.parse((await json.text()).replace(/^\uFEFF/, ''));
    } catch {
      throw Error('报告不是有效 JSON');
    }
    const { status } = await job({ type: 'match', bytes, report }, null, [bytes.buffer]).result;
    feedback.textContent = '版本匹配 · ' + format(status.records) + ' 个点 · SHA-256 ' + status.sqdSHA256;
  } catch (err) {
    feedback.textContent = '未通过 · ' + err.message;
  }
  feedback.scrollIntoView({ block: 'nearest' });
});
dlg.addEventListener('dragover', (e) => e.preventDefault());
dlg.addEventListener('drop', (e) => {
  e.preventDefault();
  if (modalName === 'library' && e.dataTransfer.files[0]) openScene(e.dataTransfer.files[0]);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
});

const pointers = new Map();
let drag = null,
  pinch = null;
function local(e) {
  const r = stage.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
function length() {
  const [[x1, y1], [x2, y2]] = pointers.values();
  return Math.max(1, Math.hypot(x1 - x2, y1 - y2));
}
function paintAt([x, y]) {
  const step = Math.max(3, ui.radius * 0.54);
  const n = Math.min(36, Math.max(1, Math.ceil(Math.hypot(x - drag.x, y - drag.y) / step)));
  for (let i = 1; i <= n; i++) {
    drag.edits += dab(
      drag.view,
      drag.mask,
      drag.x + ((x - drag.x) * i) / n,
      drag.y + ((y - drag.y) * i) / n,
      ui.radius,
      { through: ui.through, erase: drag.tool === 'eraser' }
    );
  }
  if (drag.edits) {
    const dim = dimensions(stage.clientWidth, stage.clientHeight, 850, 525);
    renderer.draw(settings(ui, drag.mask, base, ui.time, dim), true);
  }
}
function moveCursor(x, y) {
  if (ui.tool !== 'brush' && ui.tool !== 'eraser') return;
  $('cursor').hidden = false;
  Object.assign($('cursor').style, {
    left: x + 'px',
    top: y + 'px',
    width: ui.radius * 2 + 'px',
    height: ui.radius * 2 + 'px',
  });
}
stage.addEventListener('pointerdown', (e) => {
  if (!source || e.button > 2 || importing) return;
  e.preventDefault();
  stop(false);
  stage.setPointerCapture(e.pointerId);
  const [x, y] = local(e);
  pointers.set(e.pointerId, [x, y]);
  if (pointers.size >= 2) {
    drag = null;
    pinch = { r: base.radius, length: length() };
    return;
  }
  const tool = e.target.id === 'split' ? 'split' : e.shiftKey || e.button ? 'hand' : ui.tool;
  drag = { x, y, tool, edits: 0 };
  if (tool === 'brush' || tool === 'eraser') {
    clearTimeout(fineTimer);
    try {
      drag.view = projected ?? projection({ pose: base, time: ui.time });
    } catch (err) {
      drag = null;
      show(err.message);
      return;
    }
    drag.mask = stack.mask.slice();
    moveCursor(x, y);
    paintAt([x, y]);
  } else if (tool !== 'split') stage.classList.add('dragging');
});
stage.addEventListener('pointermove', (e) => {
  if (!source) return;
  const [x, y] = local(e);
  moveCursor(x, y);
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, [x, y]);
  if (pinch && pointers.size >= 2) {
    zoom((pinch.r * pinch.length) / length() / base.radius, true);
    return;
  }
  if (!drag) return;
  const dx = x - drag.x,
    dy = y - drag.y;
  if (drag.tool === 'split') splitCompare((x / stage.clientWidth) * 100);
  else if (drag.mask) paintAt([x, y]);
  else if (drag.tool === 'hand') {
    const cam = camera(base, stage.clientWidth, stage.clientHeight);
    const k = base.radius / cam.f;
    base = { ...base, target: add(add(base.target, cam.right, -k * dx), cam.up, k * dy) };
    redraw(true);
  } else {
    const k = 144 / stage.clientWidth;
    base = { ...base, yaw: (base.yaw - dx * k) % 360, pitch: clamp(base.pitch + dy * k, -72, 78) };
    redraw(true);
  }
  drag.x = x;
  drag.y = y;
});
function endDrag(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (e.pointerType === 'touch') $('cursor').hidden = true;
  if (pointers.size) return;
  stage.classList.remove('dragging');
  pinch = null;
  const stroke = drag;
  drag = null;
  if (stroke?.mask && stroke.edits && e.type !== 'pointercancel') replace(stroke.mask);
  else {
    if (stroke?.mask && e.type !== 'pointercancel') show('没有选区变化，可试试穿透模式');
    redraw();
  }
}
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);
stage.addEventListener('lostpointercapture', endDrag);
stage.addEventListener('pointerleave', () => ($('cursor').hidden = true));
stage.addEventListener(
  'wheel',
  (e) => {
    if (!source) return;
    e.preventDefault();
    zoom(Math.exp(clamp(e.deltaY * 0.0012, -0.24, 0.24)), true);
  },
  { passive: false }
);
stage.addEventListener('contextmenu', (e) => e.preventDefault());
stage.addEventListener('dblclick', () => {
  if (source && !ui.compare && ['orbit', 'hand'].includes(ui.tool)) shot(ui.shot);
});
$('split').addEventListener('input', (e) => splitCompare(e.target.valueAsNumber));
new ResizeObserver(() => {
  if (source) redraw(true);
}).observe(stage);
openScene();
