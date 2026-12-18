import { harbor } from './port.js';
import { readClip, writeClip, verifyClip, angles } from './tracks.js';
import { readPLY, writePLY, verifyPLY } from './ply.js';
import { raster } from './raster.js';
import { block } from './cut.js';
import { prepare, sweep } from './review.js';
import { createPreview } from './preview.js';
import { projectSplats } from './raster.js';
import { sample } from './motion.js';
import { camera } from './space.js';
import { signature, verifyPair } from './receipt.js';

let cloud,
  draw = null,
  skipGPU = false,
  slowFrames = 0;
function send(payload, transfer = []) {
  postMessage(payload, transfer);
}
function picture(type, pic, extra = {}) {
  const object = pic.bitmap ?? pic.pixels.buffer;
  send({ type, pic, ...extra }, [object]);
}
function open({ bytes, name }) {
  const source = !bytes
    ? harbor()
    : name.toLowerCase().endsWith('.sqd')
      ? readClip(bytes, name)
      : readPLY(bytes, name);
  const pose = angles(source)[0];
  projectSplats(source, sample(source, 0), camera(pose, 640, 360));
  send({ type: 'opened', source }, [source.p.buffer]);
}

async function task(data) {
  const { type, options, fast, cut, serial } = data;
  if (type === 'open') {
    open(data);
    return;
  }
  if (type === 'match') {
    const status = await verifyPair(data.bytes, data.report);
    send({ type: 'matched', status });
    return;
  }
  if (type === 'set') {
    cloud = data.source;
    return;
  }
  if (type === 'shots') {
    const poses = angles(cloud);
    for (let i = 0; i < poses.length; i++) {
      const pic = raster(cloud, { pose: poses[i], time: i / 6, width: 224, height: 126 });
      picture('thumb', pic, { i });
    }
    return;
  }
  if (type === 'frame') {
    let pic;
    const t0 = performance.now();
    if (fast && !skipGPU) {
      try {
        draw ??= createPreview();
        pic = draw(cloud, options);
        if (performance.now() - t0 > 145 && ++slowFrames >= 4) skipGPU = true;
      } catch {
        skipGPU = true;
      }
    }
    if (!pic) {
      const w = Math.min(options.width, 468);
      pic = raster(
        cloud,
        fast
          ? {
              ...options,
              quality: 'draft',
              width: w,
              height: Math.max(16, Math.round((w * options.height) / options.width)),
            }
          : options
      );
    }
    picture('frame', pic, {
      serial,
      mode: pic.bitmap ? 'WebGL 2' : fast ? 'CPU 快览' : 'CPU 精绘',
      ms: performance.now() - t0,
    });
    return;
  }
  if (type === 'inspect') {
    const created = prepare(data.source, cut, data.anchor);
    const report = sweep(
      data.source,
      created,
      (done, total, frame, heat) => picture('progress', heat, { done, total, frame }),
      256,
      true
    );
    report.sqdSHA256 = await signature(created.file);
    send({ type: 'complete', report });
    return;
  }
  if (type === 'export') {
    const { format, source } = data;
    if (format === 'png') {
      const pic = raster(source, options);
      if (data.split != null) {
        const after = raster(source, { ...options, cut });
        const start = Math.round((pic.width * data.split) / 100);
        for (let y = 0; y < pic.height; y++) {
          const j = (y * pic.width + start) * 4;
          pic.pixels.set(after.pixels.subarray(j, (y + 1) * pic.width * 4), j);
        }
      }
      picture('image', data.rect ? block(pic, data.rect) : pic);
      return;
    }
    const animated = format === 'sqd';
    const bytes = animated ? writeClip(source, cut) : writePLY(source, cut, options.time);
    const verified = animated
      ? verifyClip(source, cut, bytes)
      : verifyPLY(source, cut, options.time, bytes);
    const sha = await signature(bytes);
    send({ type: 'release', verified, sha, bytes }, [bytes.buffer]);
    return;
  }
  throw Error('未知操作');
}
self.onmessage = (e) =>
  task(e.data).catch((error) => send({ type: 'error', serial: e.data.serial, message: error.message }));
