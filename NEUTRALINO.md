# Neutralino 桌面外壳（WebView2 / WebKitGTK）

比 Tauri 更轻的封装：单文件二进制，Windows 渲染走系统自带的 Edge WebView2，不打包 Chromium、也不带 Node/Rust 运行时。窗口默认 1200×800，与 Electron 版一致。

## 平台矩阵

Neutralino 是桌面框架，只覆盖 Windows / Linux / macOS；Android / iOS 不适用，继续用仓库里原有的 Capacitor 流水线（`build.yml`）。

| 平台 | 产物 |
| --- | --- |
| Windows x64 | `AoiRouxTrainers-<ver>-win_x64.exe`（单文件）+ `.zip` |
| Linux x64 | `AoiRouxTrainers-<ver>-linux-x64.tar.gz`（单文件可执行）+ `.deb` |
| macOS universal | `AoiRouxTrainers-<ver>-macos-universal.app.zip` + `.dmg`（ad-hoc 签名） |
| Android / iOS | 不在本流水线内，走 `build.yml` 的 Capacitor 构建 |

## 体积对照

| 方案 | Windows 产物 | 说明 |
| --- | --- | --- |
| Neutralino（本文） | 单文件 exe，约 3–6MB | 依赖系统 WebView2，Win11 内置 / Win10 1809+ 一般已有 |
| Tauri | 便携 exe 5.8MB（本仓库 v1.11.1 实测） | Rust 运行时 + WebView2，资源压缩内嵌 |
| Electron | 便携 exe / zip，约 100MB+ | 自带 Chromium 与 Node |

## 本地构建

```bash
npm install
npm run build                       # CI=false，Node 22 实测可用
npm install -g @neutralinojs/neu resedit-cli
node scripts/pack-neutralino.mjs    # build/ → resources/，顺带同步版本号
neu update                          # 首次需要：拉 6.10.0 的各平台二进制到 bin/
neu build --release --embed-resources
node scripts/package-neutralino.mjs win|linux|mac   # 打成安装包，产物在 out/
```

中间产物：`dist/Aoi-Roux-Trainers/`（各平台二进制，资源已内嵌）；分发包在 `out/`。

打图标与版本信息（可选，CI 里已自动做）：

```bash
resedit --in dist/Aoi-Roux-Trainers/Aoi-Roux-Trainers-win_x64.exe \
  --out out/Aoi-Roux-Trainers-win_x64.exe \
  --delete-allicon --icon public/favicon/favicon.ico \
  --product-name "Aoi Roux Trainers" --file-version 1.11.1.0 --product-version 1.11.1.0
```

## CI

`.github/workflows/build-neutralino.yml`，独立于 `build.yml`（Electron）与 `build-tauri.yml`（Tauri）：

- 手动 `workflow_dispatch` → 出两种产物：裸 exe 与 zip，存 artifact；
- 推 `v*-nitro` tag → 自动挂到该 tag 的 Release。

## 约定与坑

- macOS 的 `.app` 是本脚本手工拼的（`Contents/MacOS` + `Info.plist`），`neu build --macos-bundle` 在 Linux 上会产出空目录，别用。
- Linux `.deb` 声明依赖 `libgtk-3-0` 与 `libwebkit2gtk-4.1-0`（4.0 也兼容）；没装 WebKit 的发行版需要补。
- `resources/`、`dist/`、`out/`、`bin/` 是生成目录，已加入 `.gitignore`；`neutralino.config.json` 里的 `version` 由脚本跟随 `package.json`。
- 配置里 `enableNativeAPI: false`、`nativeAllowList: []`，页面拿不到文件系统等原生能力；如需读写本地文件再显式放开。
- exe 未签名，首次运行会吃 SmartScreen 提示；要正式分发就上代码签名证书。
- WebView2 缺失的极老机器需要装 [Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)；也可改用 `--embed-resources` 之外的固定运行时方案（体积会涨到 100MB 级别，不推荐）。
- 快捷键：无浏览器的 Ctrl+T / Ctrl+W 等，页面内的空格、Enter 行为与应用内一致。
- 需要安装包（NSIS）时：`neu plugins --add @neutralinojs-contrib/builder`，在 Windows 上加 `makensis` 后出 setup.exe。
