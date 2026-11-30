// 把 neu build 的 dist 产物整理成可直接分发的安装包。
// 用法：node scripts/package-neutralino.mjs <win|linux|mac [|all]>
// 只在对应平台上做该平台能做的部分：deb 需要 dpkg-deb，dmg/codesign/icns 需要 macOS 工具链。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist', 'Aoi-Roux-Trainers');
const OUT = path.join(ROOT, 'out');
const BIN = 'Aoi-Roux-Trainers';
const APP = 'AoiRouxTrainers';
const APP_NAME = 'Aoi Roux Trainers';
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version;

const which = (cmd) => {
  try {
    execFileSync('sh', ['-c', `command -v ${cmd}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', cwd: ROOT, ...opts });
const warn = (msg) => console.warn(`[package] ${msg}`);

fs.mkdirSync(OUT, { recursive: true });
const targets = (process.argv[2] || 'all').split(',').map((s) => s.trim());
const wanted = (p) => targets.includes('all') || targets.includes(p);

function stageDir(name) {
  const dir = path.join(OUT, 'stage', name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ---------- Windows ----------
function packageWin() {
  const exe = path.join(DIST, `${BIN}-win_x64.exe`);
  if (!fs.existsSync(exe)) return warn('找不到 win_x64.exe，跳过');
  const outExe = path.join(OUT, `${APP}-${VERSION}-win_x64.exe`);
  fs.copyFileSync(exe, outExe);
  if (which('resedit')) {
    fs.rmSync(outExe);
    run('resedit', [
      '--in', exe, '--out', outExe,
      '--delete-allicon',
      '--icon', path.join(ROOT, 'public', 'favicon', 'favicon.ico'),
      '--product-name', APP_NAME,
      '--file-version', `${VERSION}.0`,
      '--product-version', `${VERSION}.0`,
      '--company-name', 'polo-aoi',
      '--legal-copyright', "Based on Onionhoney's open-source rouxtrainers",
    ]);
  } else {
    warn('没有 resedit，exe 用 Neutralino 默认图标');
  }
  run('zip', ['-9', '-j', path.join(OUT, `${APP}-${VERSION}-win_x64.zip`), outExe]);
  console.log(`[package] win: ${APP}-${VERSION}-win_x64.exe / .zip`);
}

// ---------- Linux ----------
function packageLinux() {
  const bin = path.join(DIST, `${BIN}-linux_x64`);
  if (!fs.existsSync(bin)) return warn('找不到 linux_x64，跳过');

  const tarStage = stageDir('linux');
  fs.copyFileSync(bin, path.join(tarStage, 'aoi-roux-trainers'));
  fs.chmodSync(path.join(tarStage, 'aoi-roux-trainers'), 0o755);
  run('tar', ['-czf', path.join(OUT, `${APP}-${VERSION}-linux-x64.tar.gz`), '-C', tarStage, 'aoi-roux-trainers']);

  if (!which('dpkg-deb')) {
    warn('没有 dpkg-deb，只出 tar.gz');
    return;
  }
  const root = stageDir('deb');
  const optDir = path.join(root, 'opt', 'aoi-roux-trainers');
  fs.mkdirSync(optDir, { recursive: true });
  fs.copyFileSync(bin, path.join(optDir, 'aoi-roux-trainers'));
  fs.chmodSync(path.join(optDir, 'aoi-roux-trainers'), 0o755);

  const appsDir = path.join(root, 'usr', 'share', 'applications');
  fs.mkdirSync(appsDir, { recursive: true });
  fs.writeFileSync(path.join(appsDir, 'aoi-roux-trainers.desktop'), `[Desktop Entry]
Name=${APP_NAME}
Comment=Roux method trainer
Exec=/opt/aoi-roux-trainers/aoi-roux-trainers
Icon=aoi-roux-trainers
Terminal=false
Type=Application
Categories=Education;Utility;
`);

  const iconDir = path.join(root, 'usr', 'share', 'icons', 'hicolor', '512x512', 'apps');
  fs.mkdirSync(iconDir, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'public', 'favicon', 'web-app-manifest-512x512.png'), path.join(iconDir, 'aoi-roux-trainers.png'));

  const debDir = path.join(root, 'DEBIAN');
  fs.mkdirSync(debDir, { recursive: true });
  fs.writeFileSync(path.join(debDir, 'control'), `Package: aoi-roux-trainers
Version: ${VERSION}
Section: education
Priority: optional
Architecture: amd64
Maintainer: polo-aoi <polo-aoi@users.noreply.github.com>
Depends: libgtk-3-0, libwebkit2gtk-4.1-0 | libwebkit2gtk-4.0-37
Description: Aoi Roux Trainers - minimalist Roux method trainer
 Neutralino(WebView2/WebKitGTK) desktop build of the Roux method trainer.
`);

  run('dpkg-deb', ['--root-owner-group', '--build', root, path.join(OUT, `${APP}-${VERSION}-linux-x64.deb`)]);
  console.log(`[package] linux: ${APP}-${VERSION}-linux-x64.tar.gz / .deb`);
}

// ---------- macOS ----------
function packageMac() {
  const bin = path.join(DIST, `${BIN}-mac_universal`);
  if (!fs.existsSync(bin)) return warn('找不到 mac_universal，跳过');

  const stage = stageDir('mac');
  const appPath = path.join(stage, `${APP_NAME}.app`);
  const macosDir = path.join(appPath, 'Contents', 'MacOS');
  const resDir = path.join(appPath, 'Contents', 'Resources');
  fs.mkdirSync(macosDir, { recursive: true });
  fs.mkdirSync(resDir, { recursive: true });
  fs.copyFileSync(bin, path.join(macosDir, APP));
  fs.chmodSync(path.join(macosDir, APP), 0o755);

  // 图标：macOS 上用 sips + iconutil 生成 .icns，其它平台先跳过（窗口图标由 config 指定 png）
  if (which('iconutil') && which('sips')) {
    const iconset = path.join(stage, 'AppIcon.iconset');
    fs.mkdirSync(iconset, { recursive: true });
    const png = path.join(ROOT, 'public', 'favicon', 'web-app-manifest-512x512.png');
    for (const size of [16, 32, 128, 256, 512]) {
      run('sips', ['-z', `${size}`, `${size}`, png, '--out', path.join(iconset, `icon_${size}x${size}.png`)], { stdio: 'ignore' });
      run('sips', ['-z', `${size * 2}`, `${size * 2}`, png, '--out', path.join(iconset, `icon_${size}x${size}@2x.png`)], { stdio: 'ignore' });
    }
    run('iconutil', ['-c', 'icns', iconset, '-o', path.join(resDir, 'AppIcon.icns')]);
    fs.rmSync(iconset, { recursive: true, force: true });
  }

  fs.writeFileSync(path.join(appPath, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>${APP_NAME}</string>
  <key>CFBundleDisplayName</key><string>${APP_NAME}</string>
  <key>CFBundleIdentifier</key><string>com.aoi.roux-trainers</string>
  <key>CFBundleExecutable</key><string>${APP}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`);

  // 未公证的 app 至少做 ad-hoc 签名，否则 Apple Silicon 上会被直接拒绝运行
  if (which('codesign')) {
    run('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });
  } else {
    warn('没有 codesign（非 macOS），.app 未签名');
  }

  if (which('ditto')) {
    run('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', appPath, path.join(OUT, `${APP}-${VERSION}-macos-universal.app.zip`)]);
  } else {
    run('zip', ['-9', '-q', '-r', '-y', path.join(OUT, `${APP}-${VERSION}-macos-universal.app.zip`), `${APP_NAME}.app`], { cwd: stage });
  }

  if (which('hdiutil')) {
    run('hdiutil', ['create', '-volname', APP_NAME, '-srcfolder', appPath, '-ov', '-format', 'UDZO', path.join(OUT, `${APP}-${VERSION}-macos-universal.dmg`)]);
  } else {
    warn('没有 hdiutil（非 macOS），不出 dmg');
  }
  console.log(`[package] mac: ${APP}-${VERSION}-macos-universal.app.zip`);
}

if (wanted('win')) packageWin();
if (wanted('linux')) packageLinux();
if (wanted('mac')) packageMac();
