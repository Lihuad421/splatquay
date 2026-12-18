import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const port = Number(process.argv[2] ?? 8811);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error('Use a port between 1024 and 65535.');
const types = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  svg: 'image/svg+xml',
  png: 'image/png',
};
const files = new Set(
  'air.js cetacean.js covariance.js cut.js glyphs.js harbor.svg index.html loader.js mark.svg motion.js paint.js panels.js plan.js ply.js port.js preview.js raster.js receipt.js review.js space.js studio.js style.css tracks.js'.split(
    ' '
  )
);
createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  const item = path === '/' ? 'index.html' : path.slice(1);
  if (req.headers.host !== '127.0.0.1:' + port && req.headers.host !== 'localhost:' + port) {
    res.writeHead(403).end();
    return;
  }
  if (!files.has(item) || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const v = await readFile(new URL('./' + item, import.meta.url));
    res.writeHead(200, {
      'Content-Type': types[item.split('.').pop()],
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'GET' ? v : undefined);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log('SplatQuay   http://127.0.0.1:' + port + '/'));
