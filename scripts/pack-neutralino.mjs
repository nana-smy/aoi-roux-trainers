// 把 CRA 的 build/ 产物整理成 Neutralino 的资源目录。
// 用法：npm run build && node scripts/pack-neutralino.mjs && neu build --release --embed-resources
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD_DIR = path.join(ROOT, 'build');
const RES_DIR = path.join(ROOT, 'resources');
const FAVICON_DIR = path.join(ROOT, 'public', 'favicon');

function die(msg) {
  console.error(`[pack-neutralino] ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(path.join(BUILD_DIR, 'index.html'))) {
  die('build/index.html 不存在，先跑 npm run build');
}

// Neutralino 的资源是原样内嵌进 exe 的，不做压缩，所以先剔除对运行无用的文件：
// 唯一一类是 source map（这份 CRA 构建里足有 5MB+）。LICENSE.txt 是三方库声明，保留。
const SKIP_PATTERNS = [/\.map$/];

function copyFiltered(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyFiltered(from, to);
    } else if (!SKIP_PATTERNS.some((re) => re.test(entry.name))) {
      fs.copyFileSync(from, to);
    }
  }
}

fs.rmSync(RES_DIR, { recursive: true, force: true });
copyFiltered(BUILD_DIR, RES_DIR);

// 体积微调：有 woff2 的字体就不再带旧版 woff（WebView2 只请求 woff2）；
// 桌面窗口用不到浏览器标签页的大号 svg favicon，一并去掉并清掉 index.html 里的引用。
const MEDIA_DIR = path.join(RES_DIR, 'static', 'media');
if (fs.existsSync(MEDIA_DIR)) {
  for (const name of fs.readdirSync(MEDIA_DIR)) {
    if (!name.endsWith('.woff')) continue;
    const woff2 = path.join(MEDIA_DIR, name.replace(/\.woff$/, '.woff2'));
    if (fs.existsSync(woff2)) fs.rmSync(path.join(MEDIA_DIR, name));
  }
}
const SVG_FAVICON = path.join(RES_DIR, 'favicon', 'favicon.svg');
if (fs.existsSync(SVG_FAVICON)) fs.rmSync(SVG_FAVICON);
const indexPath = path.join(RES_DIR, 'index.html');
if (fs.existsSync(indexPath)) {
  const html = fs
    .readFileSync(indexPath, 'utf8')
    .replace(/<link[^>]*favicon\.svg[^>]*>/g, ''); // 构建产物是单行压缩 HTML，只能掐标签不能按行删
  fs.writeFileSync(indexPath, html);
}

// 窗口图标：Neutralino 用 png 作运行时窗口图标；exe 图标另外用 favicon.ico 打进去。
const ICON_DIR = path.join(RES_DIR, 'icons');
fs.mkdirSync(ICON_DIR, { recursive: true });
const pngCandidates = [
  'web-app-manifest-512x512.png',
  'web-app-manifest-192x192.png',
  'apple-touch-icon.png',
  'favicon-96x96.png',
];
for (const name of pngCandidates) {
  const src = path.join(FAVICON_DIR, name);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(ICON_DIR, 'appIcon.png'));
    break;
  }
}
const icoSrc = path.join(FAVICON_DIR, 'favicon.ico');
if (fs.existsSync(icoSrc)) fs.copyFileSync(icoSrc, path.join(ICON_DIR, 'appIcon.ico'));

// 版本号跟随 package.json，避免两处手改漂移。
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const cfgPath = path.join(ROOT, 'neutralino.config.json');
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
if (cfg.version !== pkg.version) {
  cfg.version = pkg.version;
  fs.writeFileSync(cfgPath, `${JSON.stringify(cfg, null, 2)}\n`);
}

const count = fs.readdirSync(RES_DIR).length;
console.log(`[pack-neutralino] resources 就绪：${count} 个顶层条目，版本 ${pkg.version}`);
