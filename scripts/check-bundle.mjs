// Проверка бандла: размеры, имена файлов, пути, число файлов.
// Жёсткие лимиты площадок валят проверку, цели дают предупреждение.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const DIST = process.argv[2] ?? 'dist';
const MiB = 1024 * 1024;
const KiB = 1024;

const LIMITS = {
  initial: { hard: 30 * MiB, target: 5 * 1000 * 1000 },
  total: { hard: 250 * MiB, target: 10 * 1000 * 1000 },
  file: { hard: 30 * MiB, target: 512 * KiB },
  count: { hard: 8000, target: 100 },
};
const NAME_RE = /^[A-Za-z0-9_.-]+$/;
/** Единственный разрешённый внешний адрес: SDK YouTube Playables (их документация требует грузить его с youtube.com). */
const ALLOWED_EXTERNAL = new Set(['https://www.youtube.com/game_api/v1']);

const errors = [];
const warnings = [];

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else out.push({ path: relative(DIST, full).split(sep).join('/'), size: st.size });
  }
  return out;
}

let files;
try {
  files = walk(DIST);
} catch {
  console.error(`Нет папки ${DIST}. Сначала npm run build.`);
  process.exit(1);
}

const fmt = (b) => (b >= MiB ? `${(b / MiB).toFixed(2)} МиБ` : `${(b / KiB).toFixed(1)} КиБ`);

function check(label, value, { hard, target }, show = fmt) {
  if (value > hard) errors.push(`${label}: ${show(value)} больше предела ${show(hard)}`);
  else if (value > target) warnings.push(`${label}: ${show(value)} больше цели ${show(target)}`);
}

// Имена и размеры файлов
for (const f of files) {
  for (const part of f.path.split('/'))
    if (!NAME_RE.test(part)) errors.push(`Недопустимое имя: ${f.path} (только A–Z a–z 0–9 _ - .)`);
  check(`Файл ${f.path}`, f.size, LIMITS.file);
}
if (!files.some((f) => f.path === 'index.html')) errors.push('Нет index.html в корне');

const total = files.reduce((s, f) => s + f.size, 0);
check('Общий размер', total, LIMITS.total);
check('Число файлов', files.length, LIMITS.count, (n) => String(n));

// Пути в index.html: только относительные, без внешних доменов
let initial = 0;
try {
  const html = readFileSync(join(DIST, 'index.html'), 'utf8');
  initial += Buffer.byteLength(html);
  const refs = [...html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (ALLOWED_EXTERNAL.has(ref)) continue;
    if (/^(?:[a-z]+:)?\/\//i.test(ref)) errors.push(`Внешний адрес в index.html: ${ref}`);
    else if (ref.startsWith('/')) errors.push(`Абсолютный путь в index.html: ${ref}`);
  }
  // Начальный бандл: всё, что подключено из index.html, и JS-чанки (кроме лениво загружаемых lazy-*)
  const counted = new Set();
  for (const ref of refs) {
    const p = ref.replace(/^\.\//, '');
    const f = files.find((x) => x.path === p);
    if (f && !counted.has(p)) {
      counted.add(p);
      initial += f.size;
    }
  }
  for (const f of files)
    if (f.path.endsWith('.js') && !f.path.includes('lazy-') && !counted.has(f.path)) {
      counted.add(f.path);
      initial += f.size;
    }
} catch {
  // ошибка уже записана выше
}
check('Начальный бандл', initial, LIMITS.initial);

console.log(`Файлов: ${files.length}, всего ${fmt(total)}, начальный бандл ~${fmt(initial)}`);
for (const w of warnings) console.warn(`  ! ${w}`);
for (const e of errors) console.error(`  ✗ ${e}`);
if (errors.length) {
  console.error('check:bundle: ПРОВАЛ');
  process.exit(1);
}
console.log('check:bundle: OK');
