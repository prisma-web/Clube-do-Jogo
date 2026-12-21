import { crc32, inflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };
const COLOUR_CAP = 4096;

function readChunks(data) {
  if (data.length < SIGNATURE.length || !data.subarray(0, 8).equals(SIGNATURE)) throw Error("not a PNG signature");
  const chunks = [];
  let offset = 8;
  while (offset < data.length) {
    if (offset + 12 > data.length) throw Error(`truncated chunk header at byte ${offset}`);
    const length = data.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > data.length) throw Error(`truncated chunk at byte ${offset}`);
    const type = data.toString("latin1", offset + 4, offset + 8);
    const body = data.subarray(offset + 8, offset + 8 + length);
    if (crc32(data.subarray(offset + 4, offset + 8 + length)) !== data.readUInt32BE(offset + 8 + length))
      throw Error(`bad CRC in ${type} chunk`);
    chunks.push({ type, body });
    offset = end;
    if (type === "IEND") break;
  }
  if (chunks.at(-1)?.type !== "IEND") throw Error("no IEND chunk");
  if (offset !== data.length) throw Error("bytes after IEND");
  return chunks;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function decodePng(data) {
  const chunks = readChunks(data);
  const header = chunks[0];
  if (header.type !== "IHDR" || header.body.length !== 13) throw Error("first chunk is not IHDR");
  const width = header.body.readUInt32BE(0);
  const height = header.body.readUInt32BE(4);
  const [bitDepth, colourType, , , interlace] = header.body.subarray(8);
  const channels = CHANNELS[colourType];
  if (bitDepth !== 8 || !channels || interlace !== 0)
    throw Error(`unsupported PNG (bit depth ${bitDepth}, colour type ${colourType}, interlace ${interlace})`);
  const raw = inflateSync(Buffer.concat(chunks.filter((chunk) => chunk.type === "IDAT").map((chunk) => chunk.body)));
  const stride = width * channels;
  if (raw.length !== height * (stride + 1)) throw Error(`pixel data is ${raw.length} bytes, expected ${height * (stride + 1)}`);
  let previous = Buffer.alloc(stride);
  const colours = new Map();
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? line[i - channels] : 0;
      const up = previous[i];
      const corner = i >= channels ? previous[i - channels] : 0;
      if (filter === 1) line[i] = (line[i] + left) & 255;
      else if (filter === 2) line[i] = (line[i] + up) & 255;
      else if (filter === 3) line[i] = (line[i] + ((left + up) >> 1)) & 255;
      else if (filter === 4) line[i] = (line[i] + paeth(left, up, corner)) & 255;
      else if (filter !== 0) throw Error(`bad filter ${filter} on row ${y}`);
    }
    for (let x = 0; x < stride; x += channels) {
      const colour = line.toString("latin1", x, x + channels);
      const seen = colours.get(colour);
      if (seen !== undefined) colours.set(colour, seen + 1);
      else if (colours.size < COLOUR_CAP) colours.set(colour, 1);
    }
    previous = line;
  }
  return { width, height, colours: colours.size, dominant: Math.max(0, ...colours.values()) / (width * height) };
}
