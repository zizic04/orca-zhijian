// Hide the editable draft inside the files we hand out, and find it again.
// PNG: a tEXt chunk "zhijian" holding base64(gzip(JSON)).
// HTML: <script type="application/json" id="zhijian-doc">…</script>.

const KEYWORD = "zhijian";
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const response = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await response.arrayBuffer());
}

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(text: string) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function packJson(json: string) {
  const raw = new TextEncoder().encode(json);
  if (typeof CompressionStream === "undefined") return `raw:${toBase64(raw)}`;
  return `gz:${toBase64(await pipe(raw, new CompressionStream("gzip")))}`;
}

async function unpackJson(text: string) {
  if (text.startsWith("raw:")) return new TextDecoder().decode(fromBase64(text.slice(4)));
  if (text.startsWith("gz:")) {
    return new TextDecoder().decode(await pipe(fromBase64(text.slice(3)), new DecompressionStream("gzip")));
  }
  return null;
}

function isPng(bytes: Uint8Array) {
  return PNG_SIGNATURE.every((value, index) => bytes[index] === value);
}

/** Put the draft into a PNG, just before IEND. */
export async function embedInPng(png: Blob, json: string) {
  const bytes = new Uint8Array(await png.arrayBuffer());
  if (!isPng(bytes)) return png;
  const payload = new TextEncoder().encode(`${KEYWORD}\0${await packJson(json)}`);
  const chunk = new Uint8Array(12 + payload.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, payload.length);
  chunk.set([0x74, 0x45, 0x58, 0x74], 4); // tEXt
  chunk.set(payload, 8);
  view.setUint32(8 + payload.length, crc32(chunk.subarray(4, 8 + payload.length)));
  const iend = bytes.length - 12;
  return new Blob([bytes.subarray(0, iend), chunk, bytes.subarray(iend)], { type: "image/png" });
}

async function readPng(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (type === "tEXt") {
      const data = bytes.subarray(offset + 8, offset + 8 + length);
      const zero = data.indexOf(0);
      if (zero > 0 && new TextDecoder("latin1").decode(data.subarray(0, zero)) === KEYWORD) {
        return unpackJson(new TextDecoder("latin1").decode(data.subarray(zero + 1)));
      }
    }
    if (type === "IEND") break;
    offset += 12 + length;
  }
  return null;
}

export function htmlDocScript(json: string) {
  const safe = json.replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return `<script type="application/json" id="zhijian-doc">${safe}</script>`;
}

function readHtml(text: string) {
  const match = text.match(/<script type="application\/json" id="zhijian-doc">([\s\S]*?)<\/script>/);
  return match ? match[1] : null;
}

export type Unpacked = { kind: "draft"; json: string } | { kind: "image" } | { kind: "unknown" };

/** Work out whether a dropped/opened file carries a 纸间 draft. */
export async function unpackFile(file: File): Promise<Unpacked> {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (isPng(head)) {
    const json = await readPng(new Uint8Array(await file.arrayBuffer()));
    return json ? { kind: "draft", json } : { kind: "image" };
  }
  if (file.type.startsWith("image/")) return { kind: "image" };
  const text = await file.text();
  const trimmed = text.trimStart();
  if (trimmed.startsWith("{")) return { kind: "draft", json: text };
  if (/^<!doctype html|^<html/i.test(trimmed)) {
    const json = readHtml(text);
    return json ? { kind: "draft", json } : { kind: "unknown" };
  }
  return { kind: "unknown" };
}
