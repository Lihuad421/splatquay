function worker() {
  return new Worker(new URL('./loader.js', import.meta.url), { type: 'module' });
}

export function job(data, progress, transfer = []) {
  const bg = worker();
  let cancel;
  const result = new Promise((resolve, reject) => {
    const fail = (e) => {
      bg.terminate();
      reject(Error(e));
    };
    cancel = () => fail('已取消');
    bg.onmessage = (e) => {
      const r = e.data;
      if (r.type === 'progress') {
        progress?.(r);
        return;
      }
      bg.terminate();
      if (r.type === 'error') {
        reject(Error(r.message));
        return;
      }
      resolve(r);
    };
    bg.onerror = (e) => fail(e.message || '工作线程无法启动');
    bg.postMessage(data, transfer);
  });
  return { cancel, result };
}
export function pictures(source, show, fail) {
  const bg = worker();
  bg.onmessage = (e) => {
    if (e.data.type === 'error') {
      fail(e.data.message);
      bg.terminate();
      return;
    }
    show(e.data);
    if (e.data.i === 5) bg.terminate();
  };
  bg.onerror = (e) => {
    fail(e.message);
    bg.terminate();
  };
  bg.postMessage({ type: 'set', source });
  bg.postMessage({ type: 'shots' });
  return () => bg.terminate();
}
export function display(canvas, pic) {
  const { width, height, pixels, bitmap } = pic;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d', { alpha: false });
  if (bitmap) {
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
  } else ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
}
export function dimensions(width, height, maxW, maxH) {
  const k = Math.min(maxW / width, maxH / height);
  return { width: Math.max(16, Math.round(k * width)), height: Math.max(16, Math.round(k * height)) };
}
export function settings(ui, mask, pose, time, dim) {
  const { method, mode, brightness, glow, size } = ui;
  const options = {
    pose,
    time,
    ...dim,
    method,
    brightness: brightness / 100,
    glow: glow / 100,
    size: size / 100,
  };
  if (!ui.compare && mode === 'removed') options.cut = mask;
  if (!ui.compare && mode === 'tint') options.tint = mask;
  return options;
}

// Motion and settled frames have separate queues. Collapse a burst of input
// into one latest request; never build up a backlog of serialized clouds.
export function painter(source, present, fail) {
  let serial = 0,
    lastSerial = -1,
    stable = 0,
    dead = false;
  function lane(fast) {
    const bg = worker();
    let busy = null,
      pending = null,
      first = null;
    bg.postMessage({ type: 'set', source });
    const send = (x, second = false) => {
      const options = second ? { ...x.options, cut: x.compare } : x.options;
      bg.postMessage({ type: 'frame', options, fast, serial: x.serial });
    };
    function start() {
      if (!pending || busy || dead) return;
      busy = pending;
      pending = null;
      send(busy);
    }
    function finish() {
      first = null;
      busy = null;
      start();
    }
    bg.onmessage = (e) => {
      const data = e.data;
      if (data.type === 'error') {
        first?.pic.bitmap?.close();
        if (busy.serial === serial || !pending) fail(data.message, fast);
        finish();
        return;
      }
      const stale =
        dead || data.serial <= lastSerial || data.serial < stable || (!fast && data.serial !== serial);
      if (stale) {
        first?.pic.bitmap?.close();
        data.pic.bitmap?.close();
        finish();
        return;
      }
      if (busy.compare && !first) {
        first = data;
        send(busy, true);
        return;
      }
      lastSerial = data.serial;
      present(first || data, first ? data : null, busy);
      finish();
    };
    bg.onerror = (e) => {
      finish();
      fail(e.message || '绘制线程异常', fast);
    };
    return {
      offer(x) {
        pending = x;
        start();
      },
      clear() {
        pending = null;
      },
      end() {
        bg.terminate();
        first?.pic.bitmap?.close();
      },
    };
  }
  const high = lane(false),
    live = lane(true);
  return {
    draw(options, fast = false, compare = null, rect = null) {
      const x = { serial: ++serial, options, compare, rect, fast };
      if (fast) {
        high.clear();
        live.offer(x);
      } else {
        stable = serial;
        live.clear();
        high.offer(x);
      }
    },
    end() {
      dead = true;
      high.end();
      live.end();
    },
  };
}

export function writePNG(pic) {
  const c = document.createElement('canvas');
  display(c, pic);
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(Error('无法编码 PNG'))), 'image/png')
  );
}
export function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
