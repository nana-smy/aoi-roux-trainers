// 把 resources/ 拷进 iOS 壳的资源目录，并把 512 图标转成 1024 的 AppIcon（需要 sips，仅 macOS）。
// 用法：node scripts/pack-ios-shell.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'resources');
const WWW = path.join(ROOT, 'ios-shell', 'App', 'Resources', 'www');
const ICONSET = path.join(ROOT, 'ios-shell', 'App', 'Assets.xcassets', 'AppIcon.appiconset');

if (!fs.existsSync(path.join(SRC, 'index.html'))) {
  console.error('[pack-ios-shell] resources/index.html 不存在，先跑 pack-neutralino.mjs');
  process.exit(1);
}

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });
fs.cpSync(SRC, WWW, { recursive: true });

const source = path.join(ROOT, 'public', 'favicon', 'web-app-manifest-512x512.png');
if (fs.existsSync(source)) {
  fs.mkdirSync(ICONSET, { recursive: true });
  const target = path.join(ICONSET, 'icon.png');
  if (process.platform === 'darwin') {
    execFileSync('sips', ['-z', '1024', '1024', source, '--out', target], { stdio: 'ignore' });
  } else {
    fs.copyFileSync(source, target);
  }
}

const count = fs.readdirSync(WWW).length;
console.log(`[pack-ios-shell] www 就绪：${count} 个顶层条目`);
