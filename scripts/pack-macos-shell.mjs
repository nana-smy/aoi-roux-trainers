// 把 resources/ 拷进 macOS 壳，并生成 AppIcon.icns（仅 macOS 可用 sips/iconutil）。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'resources');
const APP = path.join(ROOT, 'macos-shell', 'App', 'Resources');
const WWW = path.join(APP, 'www');

if (!fs.existsSync(path.join(SRC, 'index.html'))) {
  console.error('[pack-macos-shell] resources/index.html 不存在，先跑 pack-neutralino.mjs');
  process.exit(1);
}

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });
fs.cpSync(SRC, WWW, { recursive: true });

const png = path.join(ROOT, 'public', 'favicon', 'web-app-manifest-512x512.png');
if (fs.existsSync(png) && process.platform === 'darwin') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'icon-'));
  const iconset = path.join(tmp, 'AppIcon.iconset');
  fs.mkdirSync(iconset);
  for (const size of [16, 32, 64, 128, 256, 512]) {
    execFileSync('sips', ['-z', `${size}`, `${size}`, png, '--out', path.join(iconset, `icon_${size}x${size}.png`)], { stdio: 'ignore' });
    execFileSync('sips', ['-z', `${size * 2}`, `${size * 2}`, png, '--out', path.join(iconset, `icon_${size}x${size}@2x.png`)], { stdio: 'ignore' });
  }
  fs.mkdirSync(APP, { recursive: true });
  execFileSync('iconutil', ['-c', 'icns', iconset, '-o', path.join(APP, 'AppIcon.icns')]);
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`[pack-macos-shell] www 就绪：${fs.readdirSync(WWW).length} 个顶层条目`);
