// Сборка ZIP под площадки: index.html в корне архива.
// npm run build:zip               — обе площадки
// npm run build:zip -- playgama   — только одна
// Для каждой: vite build --mode <площадка>, check:bundle, архив в release/.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const TARGETS = ['playgama', 'youtube'];
const DIST = 'dist';
const OUT = 'release';

const asked = process.argv.slice(2);
const targets = asked.length ? asked : TARGETS;
for (const t of targets)
  if (!TARGETS.includes(t)) {
    console.error(`Неизвестная площадка: ${t}. Есть: ${TARGETS.join(', ')}`);
    process.exit(1);
  }

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

/** Минимальный ZIP (deflate), без внешних зависимостей. Дата файлов фиксирована: архив воспроизводим. */
function zip(files) {
  const DOS_TIME = 0;
  const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const locals = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const packed = deflateRawSync(data, { level: 9 });
    const useDeflate = packed.length < data.length;
    const body = useDeflate ? packed : data;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // имена в UTF-8
    local.writeUInt16LE(useDeflate ? 8 : 0, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, body);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(useDeflate ? 8 : 0, 10);
    cen.writeUInt16LE(DOS_TIME, 12);
    cen.writeUInt16LE(DOS_DATE, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(body.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += local.length + nameBuf.length + body.length;
  }
  const cenSize = central.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cenSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...central, end]);
}

// Инструменты запускаем через node напрямую: без shell и одинаково на всех ОС
const run = (args) => execFileSync(process.execPath, args, { stdio: 'inherit' });

run(['node_modules/typescript/bin/tsc', '--noEmit']);
mkdirSync(OUT, { recursive: true });
for (const t of targets) {
  console.log(`\n=== ${t} ===`);
  run(['node_modules/vite/bin/vite.js', 'build', '--mode', t]);
  run(['scripts/check-bundle.mjs', DIST]);
  const files = walk(DIST).map((full) => ({
    name: relative(DIST, full).split(sep).join('/'),
    data: readFileSync(full),
  }));
  const archive = zip(files);
  const out = join(OUT, `somewhere-${t}.zip`);
  writeFileSync(out, archive);
  console.log(`${out}: ${files.length} файлов, ${(archive.length / 1024 / 1024).toFixed(2)} МиБ`);
}
