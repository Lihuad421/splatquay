import { icon } from './glyphs.js';
import { layers } from './space.js';
export const $ = (id) => document.getElementById(id);
export const esc = (v) =>
  String(v).replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]
  );
export const format = (v) => v.toLocaleString('en-US');
export function btn(a, i, label, css = '', text = '', v = '', s = 18) {
  return `<button type="button" data-a="${a}" data-v="${v}" aria-label="${esc(label)}" title="${esc(label)}" class="${css}">${i ? icon(i, s) : ''}${text ? `<span>${text}</span>` : ''}</button>`;
}
const tool = (i, label) => btn('tool', i, label, 'tool', '', i, 20);
const mode = (i, label, key) => btn('mode', i, label, 'mode', label, key, 16);
export const names = ['原始场景', '固定遮罩', '空间剔除', '选区着色'];
const type = (i, t, v) => btn('type', i, t, 'type', t, v, 16);
const iconSet = ['city', 'fish', 'tower', 'lantern', 'stamp', 'ship', 'stars', 'flower', 'tag', 'points'];
const tint = [
  '#7f9aff',
  '#65dbf8',
  '#ffa861',
  '#ffd25c',
  '#56f3d2',
  '#ffa18e',
  '#c696ff',
  '#ff7abb',
  '#fc97ee',
  '#83b4ff',
];
export const order = [3, 4, 8, 1, 5, 7, 2, 0, 6, 9];

function axis() {
  return `<svg viewBox="-37 -37 74 74" width="78" height="78" id="axis" aria-label="相机方向">${['X', 'Y', 'Z'].map((name, i) => `<g id="axis${i}" style="color:${['#ff798c', '#89e487', '#6597ff'][i]}"><path stroke="currentColor" stroke-width="2"/><g><circle r="8" fill="currentColor"/><text x="0" y="3" text-anchor="middle" font-size="9" font-family="Arial" font-weight="700" fill="#10121b">${name}</text></g></g>`).join('')}<circle r="3" fill="#e1e5f8"/></svg>`;
}
export function shell() {
  return `<header><div class="identity"><img src="./mark.svg" width="40" height="40" alt=""><strong>SplatQuay</strong><b>霓港</b></div>
 <i class="divider"></i>
 <button id="fileButton" data-a="library" title="项目与导入">${icon('folder', 18)}<span id="filename">浮鲸夜航</span>${icon('down', 15)}</button>
 <nav class="switch" aria-label="工作区">${btn('workspace', 'layout', '空间编辑', 'active', '空间编辑', 'edit', 16)}${btn('workspace', 'scan', '交付巡检', '', '交付巡检', 'audit', 16)}</nav>
 <div class="head-actions">${btn('undo', 'undo', '撤销选区修改 (Ctrl Z)')}${btn('redo', 'redo', '重做选区修改 (Ctrl Y)')}<i class="divider"></i>${btn('guide', 'help', '操作指引和快捷键', 'guide')}${btn('export', 'send', '导出', 'primary', '导出', '', 16)}</div>
 </header>
 <main>
  <div class="workspace">
   <div class="viewrow">
    <div class="tools" role="toolbar" aria-label="编辑工具">
     ${tool('orbit', '环绕旋转 V')}${tool('hand', '平移 H')}<i></i>
     ${tool('brush', '选取画笔 B')}${tool('eraser', '取消选取 E')}${btn('tool', 'focus', '回到当前预设机位 F', 'tool', '', 'focus', 20)}
     <i></i>${btn('tint', 'eye', '选区着色 T', 'tool', '', '', 20)}${btn('compare', 'wipe', '拖动对比原景与剔除结果 C', 'tool', '', '', 20)}
     ${btn('remember', 'pin', '记录当前镜头', 'tool', '', '', 20)}
     <span class="space"></span>${btn('capture', 'camera', '保存精绘 PNG', 'tool screenshot', '', '', 20)}${btn('guide', 'key', '快捷键', 'tool shortcuts', '', '', 20)}
    </div>
    <section class="monitor" id="monitor" aria-label="三维场景">
     <div id="stage" data-tool="orbit">
      <canvas id="image" width="1032" height="580" aria-label="高斯场景，可拖动旋转、滚轮缩放"></canvas>
      <canvas id="second" hidden></canvas>
      <div id="flat" hidden></div>
      <div id="bracket" hidden><b></b><b></b><b></b><b></b></div>
      <div id="cursor" hidden></div>
      <div id="separator" hidden><span>${icon('wipe', 16)}</span><input type="range" min="2" max="98" id="split" aria-label="对比滑杆"/></div>
     </div>
     <div class="preview-ui">
      <div class="modes glass">${mode('cube', names[0], 'original')}${mode('square', names[1], 'flat')}${mode('cut', names[2], 'removed')}</div>
      <div class="top-right glass">${btn('guideView', 'focus', '检查画幅 16 比 9')}${btn('expand', 'frame', '放大工作区 Z')}</div>
      <div class="compass">${axis()}</div>
      <div class="camera-tools glass">${btn('zoom', 'add', '放大', '', '', 'in')}<button data-a="resetZoom" id="scaleView" title="恢复镜头距离">100%</button>${btn('zoom', 'minus', '缩小', '', '', 'out')}</div>
      <div class="tag glass" id="infoLine"><i></i><b id="visible">…</b><small>SPLATS</small><em></em><span id="modeLabel">正在载入</span></div>
      <div id="notice" hidden></div>
      <div id="brushTools" class="glass" hidden>${icon('brush', 15)}<input id="size" type="range" min="5" max="110" value="32" aria-label="画笔半径"><b id="sizeNumber">32 px</b>${btn('through', 'layer', '选中前后所有层', '', '穿透', '', 14)}</div>
      <div class="progress" id="drawing" hidden></div>
     </div>
    </section>
   </div>
   <section id="timeline">
    <div class="controls">
     <div class="timegroup">${btn('step', 'back', '上个镜头', '', '', 'prev')}${btn('play', 'play', '播放或暂停 Space', 'play', '', '', 16)}${btn('step', 'fast', '下个镜头', '', '', 'next')}<span class="timer"><b id="timecode">00:00.0</b><em>/</em>00:12.0</span></div>
     <div class="time-actions">${btn('speed', '', '切换速度', 'speed', '1×')}${btn('animate', 'curve', '播放时环绕机位', 'auto', '环绕运镜', '', 17)}${btn('cycle', 'loop', '循环播放', 'cycle')}<i class="divider"></i>${btn('showMarks', 'view', '已存镜头', 'marks', '镜头簿', '', 16)}</div>
    </div>
    <div class="slider"><div class="ticks">${Array.from({ length: 13 }, (_, i) => `<small>${i % 2 ? '' : String(i).padStart(2, '0') + 's'}</small>`).join('')}</div><div class="track"><i id="fill"></i></div>
     <input type="range" id="seek" min="0" max="1200" value="0" aria-label="时间线，百分之一秒"/>
    </div>
    <div class="film" id="film">${Array.from({ length: 6 }, (_, i) => `<button data-a="shot" data-v="${i}" aria-label="机位 ${i + 1}"><canvas id="thumb${i}" width="224" height="126"></canvas><div><b>0${i + 1}</b><span>${['鲸港全景', '灯桥仰望', '花塔侧影', '云端俯瞰', '鲸吻特写', '回港逆光'][i]}</span></div></button>`).join('')}</div>
   </section>
  </div>
  <aside>
   <div class="tabs">${btn('tab', 'layer', '图层', '', '图层', 'layers', 17)}${btn('tab', 'sliders', '画面设置', '', '画面', 'look', 17)}${btn('tab', 'scan', '巡检', '', '巡检', 'review', 17)}</div>
   <div id="panel"></div>
  </aside>
 </main>`;
}
export function layerTable(cloud) {
  return `<div class="panel-title"><h2>剔除清单</h2><span class="count" id="total">0</span>${btn('clear', 'clean', '清空选区', 'faint', '清空', '', 14)}</div>
 <div class="checklist">${order
   .filter((i) => cloud.counts[i] > 0)
   .map(
     (i) =>
       `<button data-a="select" data-v="${i}" role="checkbox" aria-checked="false" class="layer" style="--ink:${tint[i]}"><i>${icon(iconSet[i], 18)}</i><span>${layers[i]}</span><small>${format(cloud.counts[i])}</small><b>${icon('tick', 12)}</b></button>`
   )
   .join('')}
 ${cloud.local ? `<div class="hint">${icon('brush', 15)}选画笔后在场景里涂抹。切到橡皮可撤销部分选区，勾选整行会同时选择所有点。</div>` : ''}
 </div>
 <div class="panel-bottom">
  <div class="picked"><div><i>${icon('cut', 24)}</i><div><span>剔除后保留</span><h3 id="remaining">—</h3></div><div class="orbit-mark">${icon('points', 56)}</div></div><div class="bar"><b id="bar"></b></div><div class="legend"><span>保留 <em id="ratio">—</em></span><span>剔除 <em id="excluded">—</em></span></div></div>
  ${btn('review', 'scan', '多视角巡检', 'primary full', '多视角巡检 <small>24 帧</small>', '', 18)}
 </div>`;
}
function slider(name, label, i, min, max, v) {
  return `<label class="control"><span>${icon(i, 17)}${label}<output id="out-${name}">${v}%</output></span><input type="range" data-field="${name}" min="${min}" max="${max}" value="${v}"></label>`;
}
export function lookTable(ui, local) {
  return `<div class="tall"><div class="panel-title"><h2>渲染方式</h2>${btn('default', 'replay', '恢复默认画面', 'faint', '重置', '', 14)}</div>
 <div class="type-row">${type('cube', '高斯', 'splat')}${type('points', '点云', 'dots')}${type('depth', '深度', 'depth')}</div>
 ${slider('brightness', '曝光', 'sun', 50, 145, ui.brightness)}
 ${local ? '' : slider('glow', '辉光', 'stars', 0, 150, ui.glow)}
 ${slider('size', '点径', 'points', 45, 165, ui.size)}
 <div class="group"><h2>参考遮罩</h2>
 <p id="anchorText"></p>${btn('anchor', 'square', '用当前视角重设遮罩', 'outline full', '用当前视角重设', '', 16)}
 ${btn('unanchor', 'replay', '恢复首帧遮罩', 'faint full', '恢复首帧遮罩', '', 15)}</div>
 <div class="hint">${icon('help', 16)}画面设置只影响预览和 PNG。巡检使用标准参数，空间文件保留原始点径和颜色。</div></div>`;
}
export function reviewTable() {
  return `<div class="tall"><div class="panel-title"><h2>多视角巡检</h2><span class="count">6 × 4</span></div><div id="details"></div></div>
 <div class="panel-bottom"><div id="reportButtons"></div>${btn('review', 'scan', '运行多视角巡检', 'primary full', '运行多视角巡检', '', 18)}</div>`;
}
export function reportContent(state) {
  const { report, done, error } = state;
  if (error) return `<div class="hint danger">${icon('warning')}${esc(error)}</div>`;
  if (!report) {
    return `<div class="empty-review">${icon('scan', 47)}<h3>${done !== null ? '正在对比 ' + done + ' / 24' : '换个角度还能看到吗？'}</h3><p>将原场景和导出后回读的 SQD 放到相同机位，检查固定遮罩能否挡住选区造成的像素变化。</p></div><div class="bar"><b style="width:${(100 * (done || 0)) / 24}%"></b></div><div class="hint">${icon('clock', 15)}6 个机位，间隔 3 秒，固定 256 × 144 画幅。选区或参考遮罩改变后需要重新检查。</div>`;
  }
  const { verified, flat, frames } = report;
  return `<div class="result"><span>${icon('shield', 17)}空间文件已回读</span><b>剔除 ${format(verified.excluded)} 点</b><small>逐项吻合 · 保留 ${format(verified.records)} 点</small></div>
 <div class="summary"><div>遮罩外出现变化<b>${flat.exposed} <small>/ 24 帧</small></b></div><div>框内未变像素<b>${format(flat.collateral)}</b></div></div>
 <div class="matrix">${['机位', '0s', '3s', '6s', '9s'].map((x) => `<small>${x}</small>`).join('')}${frames.map((f, i) => `${i % 4 ? '' : `<b>0${f.shot + 1}</b>`}<button class="${f.outside ? 'leak' : f.changed ? 'safe' : 'blind'}" data-a="heat" data-v="${i}" title="${f.seconds}s · 框外 ${f.outside} 个变化像素">${f.changed ? f.outside : '—'}</button>`).join('')}</div>
 <div class="tiny">点击数字看差异图 · 破折号表示该帧未测到变化</div>
 ${btn('heat', 'graph', '查看框外变化最多的帧', 'outline full', '查看最大偏差帧', '' + flat.worst, 16)}`;
}

export function windowTitle(i, t) {
  return `<div class="dialog-title"><i>${icon(i, 20)}</i><h2 id="dialogTitle">${t}</h2>${btn('close', 'close', '关闭')}</div>`;
}
export function guide() {
  return (
    windowTitle('help', '一次空间交付') +
    `<div class="pad guide-text"><div class="hero-guide"><b>浮鲸夜航</b><span>12 s · 动态高斯场景</span></div>
 <p>设想灯会要把场景交给巡展方，传信灯还没获准公开。它会移动，还会在水面倒映。如何交付一个对方可以自由转动的版本？</p>
 <ol><li><b>固定遮罩</b>已按首帧的选区外框标定。试着按空格播放，或切到第五个机位。</li><li><b>空间剔除</b>在绘制和写文件时跳过选中的点。旋转镜头，检查留下的空隙。</li><li><b>多视角巡检</b>对比原景和回读文件，点开热力图复核。它只验证你的选区和抽样视角，仍需人工确认选区完整。</li></ol>
 <h3>操控</h3><p>拖动旋转 · 滚轮缩放 · 双指捏合 · 双击复位 · 右键或按住 Shift 拖动平移。画笔选中圆内前层点的中心，打开穿透可选中背面。橡皮只从选区移除。</p>
 <div class="shortcuts-list">${[
   ['V', '旋转'],
   ['H', '平移'],
   ['B', '画笔'],
   ['E', '橡皮'],
   ['T', '选区着色'],
   ['C', '剔除对比'],
   ['F', '复位'],
   ['Z', '放大工作区'],
   ['1–6', '切换机位'],
   ['Space', '播放 / 暂停'],
   ['Ctrl Z', '撤销选区'],
   ['Ctrl Y', '重做选区'],
 ]
   .map(([k, v]) => `<span><kbd>${k}</kbd>${v}</span>`)
   .join('')}</div>
 ${btn('try', 'play', '从首帧试看固定遮罩', 'primary full', '从首帧试看固定遮罩')}</div>`
  );
}
export function library(cloud) {
  return (
    windowTitle('folder', '切换场景') +
    `<div class="pad">
 <div class="hero-guide"><b>浮鲸夜航</b><span>原创示例 · 112,384 个高斯点</span></div>
 ${btn('harbor', 'replay', '载入全新示例', 'outline full', '载入全新示例')}
 <div class="file-drop" id="drop">${icon('points', 35)}<h3>打开本地 PLY 或 SQD</h3><p>可在此拖入文件。最多 30 万点、64 MiB。PLY 需要 RGB 或直流颜色，坐标以 Y 为上。网格和大端文件不支持。</p>
 ${btn('choose', 'folder', '选择本地文件', 'primary', '选择文件')}</div>
 ${btn('checkPair', 'shield', '核对 SQD 与巡检报告', 'outline full', '核对 SQD 与巡检报告')}
 <p class="tiny">接收方可同时选择一个 SQD 和一份 JSON。核对文件摘要、记录数和报告内部汇总，无法证明报告来源。核对不会更换当前场景。</p>
 <div id="receipt" role="status"></div>
 <div class="hint">${icon('warning', 16)}切换成功后将替换当前场景「${esc(cloud.name)}」，并清空选区、镜头簿和巡检记录。文件在本机处理。</div>
 </div>`
  );
}
export function release(ui, stats, report) {
  const n = stats.total;
  const ready = report?.verified.excluded === n;
  const view = ui.compare
    ? '原景 / 空间剔除'
    : { original: '原始场景', removed: '空间剔除', tint: '选区着色', flat: '固定遮罩' }[ui.mode];
  return (
    windowTitle('send', '导出与复核') +
    `<div class="pad"><div class="export-info">${icon('cut', 25)}<div><b>空间文件将剔除 ${format(n)} 点</b><small>${!n ? '未选中目标，将导出全部记录' : ready ? '已完成本次选区的多视角巡检' : '本次选区尚未巡检，建议先复核'}</small></div></div>
 ${[
   ['sqd', 'curve', '动态场景', 'SQD', '保留颜色、基础动作与空间点。下载前逐项回读。'],
   [
     'ply',
     'points',
     '当前时刻的几何',
     'PLY',
     '二进制小端 · SH0，保留当前坐标、尺度和旋转，去除动作和环境。',
   ],
   ['png', 'camera', '当前画面', 'PNG', view + ' · 精绘，不含操作控件。'],
   ['json', 'file', '巡检报告', 'JSON', '24 帧比较结果和动态文件摘要，不含原场景。'],
 ]
   .map(
     ([k, i, t, b, desc]) =>
       `<button class="export-row" data-a="save" data-v="${k}" ${k === 'json' && !ready ? 'disabled' : ''}><i>${icon(i, 21)}</i><span><b>${t} <code>${b}</code></b><small>${desc}</small></span>${icon('load', 17)}</button>`
   )
   .join('')}
 <p class="tiny">PNG 仅用于评审。若预览为原景或着色，图片仍会显示目标。空间文件始终按清单剔除，不写入历史选区。回读验证无法识别未被选中的内容。</p>
 <div id="receipt" role="status"></div>${!ready && n ? btn('review', 'scan', '先去巡检', 'outline full', '先去巡检') : ''}</div>`
  );
}
export function heatView(report, i, poses) {
  const f = report.frames[i];
  return (
    windowTitle('graph', `0${f.shot + 1} · ${esc(poses[f.shot].name)} · ${f.seconds} 秒`) +
    `<div class="pad heat"><canvas id="heatmap"></canvas>
 <div class="swatches"><span>框外变化 <b>${f.outside}</b></span><span>框内变化 <b>${f.changed - f.outside}</b></span><span>框内未变 <b>${f.collateral}</b></span></div>
 <p>原景与空间剔除版逐像素比较，任一 RGB 通道相差超过 12 就记为变化。光晕、倒影和后方被露出的景物也会被计入。单位为像素。</p>
 <div class="compare-actions">${btn('heat', 'left', '上一帧', 'outline', '', String((i + 23) % 24))}<strong>${i + 1} / 24</strong>${btn('heat', 'right', '下一帧', 'outline', '', String((i + 1) % 24))}${btn('jump', 'view', '回到该机位检查遮罩', 'primary', '现场查看', String(i), 16)}</div></div>`
  );
}
export function book(marks) {
  return (
    windowTitle('view', '镜头簿与编辑方案') +
    `<div class="pad">${btn('remember', 'pin', '记录当前镜头', 'primary full', '记录当前镜头')}<p>记录位置、角度和时刻，方便往返对照。最多可存 12 个镜头。</p>
 <div class="compare-actions">${btn('plan', 'load', '保存编辑方案', 'outline full', '保存方案', '', 15)}${btn('restore', 'folder', '读取编辑方案', 'outline full', '读取方案', '', 15)}</div>
 <p class="tiny">方案保存当前选区、镜头簿、视角和遮罩基准。读取时会核对场景摘要，替换选区和镜头簿。仅供内部复核，含原始点的行号，不随交付文件发送。</p>
 ${marks.map((m, i) => `<div class="bookmark">${btn('recall', 'view', '转到镜头 ' + (i + 1), '', '镜头 ' + (i + 1) + ' · ' + (m.time * 12).toFixed(1) + ' s · ' + Math.round(m.pose.yaw) + '°', i)}${btn('forget', 'clean', '移除镜头 ' + (i + 1), '', '', i, 16)}</div>`).join('')}</div>`
  );
}
