// 把打包好的资源拷到最小安卓壳的 assets/www，并生成启动图标。
// 用法：node scripts/pack-android-shell.mjs（先跑 npm run build + pack-neutralino.mjs）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'resources');
const APP = path.join(ROOT, 'android-shell', 'app', 'src', 'main');
const WWW = path.join(APP, 'assets', 'www');
const DRAWABLE = path.join(APP, 'res', 'drawable');

if (!fs.existsSync(path.join(SRC, 'index.html'))) {
  console.error('[pack-android-shell] resources/index.html 不存在，先跑 pack-neutralino.mjs');
  process.exit(1);
}

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });
fs.cpSync(SRC, WWW, { recursive: true });

// 启动图标：512 方图直接当 drawable 用，避免再引一套 mipmap 结构
fs.mkdirSync(DRAWABLE, { recursive: true });
const icon = path.join(ROOT, 'public', 'favicon', 'web-app-manifest-512x512.png');
if (fs.existsSync(icon)) fs.copyFileSync(icon, path.join(DRAWABLE, 'ic_launcher.png'));

const files = fs.readdirSync(WWW).length;
console.log(`[pack-android-shell] assets/www 就绪：${files} 个顶层条目`);
