import { deflateSync } from 'zlib';

/** Pixel layouts pdf.js hands back for decoded images (ImageKind in pdf.js). */
export const GRAYSCALE_1BPP = 1, RGB_24BPP = 2, RGBA_32BPP = 3;

let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/**
 * A PNG of raw pixels, with no native image library: 1-bit grey (rows padded
 * to whole bytes, 1 = white, as pdf.js gives it), 8-bit RGB or RGBA.
 */
export function encodePng(width: number, height: number, data: Uint8Array | Uint8ClampedArray, kind: number): Buffer {
  const channels = kind === RGBA_32BPP ? 4 : kind === RGB_24BPP ? 3 : 1;
  const rowIn = kind === GRAYSCALE_1BPP ? Math.ceil(width / 8) : width * channels;
  const raw = Buffer.alloc((rowIn + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (rowIn + 1)] = 0; // no filter
    Buffer.from(data.buffer, data.byteOffset + y * rowIn, rowIn).copy(raw, y * (rowIn + 1) + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = kind === GRAYSCALE_1BPP ? 1 : 8; // bit depth
  header[9] = kind === RGBA_32BPP ? 6 : kind === RGB_24BPP ? 2 : 0; // colour type
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]);
}
