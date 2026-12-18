import { crc32, deflateSync } from 'node:zlib';
function integer(i) {
  const a = Buffer.alloc(4);
  a.writeUInt32BE(i);
  return a;
}
function block(key, data) {
  const source = Buffer.concat([Buffer.from(key, 'ascii'), data]);
  return Buffer.concat([integer(data.length), source, integer(crc32(source))]);
}
export function encode({ pixels, width, height }) {
  const data = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) {
    let i = y * (width * 3 + 1);
    data[i++] = 1;
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 3; c++) {
        const j = 4 * (y * width + x) + c;
        data[i++] = pixels[j] - (x ? pixels[j - 4] : 0);
      }
  }
  const hdr = Buffer.concat([integer(width), integer(height), Buffer.from([8, 2, 0, 0, 0])]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    block('IHDR', hdr),
    block('IDAT', deflateSync(data, { level: 8 })),
    block('IEND', Buffer.alloc(0)),
  ]);
}
