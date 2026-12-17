// Компактная запись карты исследованного: по чанку ключ и маска 128 байт,
// сжатая PackBits (маски почти всегда из 0x00 и 0xFF), затем base64.

const MASK_BYTES = 128;

/**
 * PackBits: заголовок 0–127 — дальше n+1 байт как есть, 129–255 — следующий байт
 * повторить 257−n раз. Полная или пустая маска — 4 байта, худший случай — 129.
 */
export function rleEncode(src: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < src.length) {
    let run = 1;
    while (i + run < src.length && run < 128 && src[i + run] === src[i]) run++;
    if (run >= 2) {
      out.push(257 - run, src[i] as number);
      i += run;
      continue;
    }
    // Литералы до следующего повтора
    const start = i;
    while (i < src.length && i - start < 128 && !(i + 1 < src.length && src[i] === src[i + 1])) i++;
    out.push(i - start - 1);
    for (let k = start; k < i; k++) out.push(src[k] as number);
  }
  return Uint8Array.from(out);
}

export function rleDecode(src: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let o = 0;
  let i = 0;
  while (i < src.length && o < size) {
    const h = src[i++] as number;
    if (h < 128) {
      for (let k = 0; k <= h && i < src.length && o < size; k++) out[o++] = src[i++] as number;
    } else if (h > 128) {
      const n = 257 - h;
      out.fill(src[i++] ?? 0, o, Math.min(size, o + n));
      o += n;
    }
  }
  return out;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  const STEP = 0x8000;
  for (let i = 0; i < bytes.length; i += STEP) s += String.fromCharCode(...bytes.subarray(i, i + STEP));
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Формат записи: [ключ u32][длина RLE u16][RLE]… */
export function encodeExplored(entries: Iterable<[number, Uint8Array]>): string {
  const parts: Uint8Array[] = [];
  let total = 0;
  for (const [key, mask] of entries) {
    const rle = rleEncode(mask);
    const head = new Uint8Array(6);
    const view = new DataView(head.buffer);
    view.setUint32(0, key);
    view.setUint16(4, rle.length);
    parts.push(head, rle);
    total += 6 + rle.length;
  }
  const all = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  return toBase64(all);
}

/** Битые данные не роняют игру: читаем, сколько получилось. */
export function decodeExplored(text: string): [number, Uint8Array][] {
  const out: [number, Uint8Array][] = [];
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(text);
  } catch {
    return out;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  while (o + 6 <= bytes.length) {
    const key = view.getUint32(o);
    const len = view.getUint16(o + 4);
    o += 6;
    if (o + len > bytes.length) break;
    out.push([key, rleDecode(bytes.subarray(o, o + len), MASK_BYTES)]);
    o += len;
  }
  return out;
}
