# Neutralino（WebView2）Windows 客户端

比 Tauri 更轻的 Windows 外壳：单文件 exe，渲染走系统自带的 Edge WebView2，不打包 Chromium、也不带 Node/Go/Rust 运行时。默认窗口尺寸与 Electron 版一致（1200×800）。

## 产物对照

| 方案 | Windows 产物 | 说明 |
| --- | --- | --- |
| Neutralino（本文） | 单文件 exe，约 3–6MB | 依赖系统 WebView2，Win11 内置 / Win10 1809+ 一般已有 |
| Tauri | 便携 exe / NSIS，约 10–15MB | Rust 运行时 + WebView2 |
| Electron | 便携 exe / zip，约 100MB+ | 自带 Chromium 与 Node |

## 本地构建

```bash
npm install
npm run build                       # CI=false，Node 22 实测可用
npm install -g @neutralinojs/neu resedit-cli
node scripts/pack-neutralino.mjs    # build/ → resources/，顺带同步版本号
neu build --release --embed-resources
```

产物：`dist/Aoi-Roux-Trainers/Aoi-Roux-Trainers-win_x64.exe`（资源已内嵌，单文件即可分发）。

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

- `resources/`、`dist/` 是生成目录，已加入 `.gitignore`；`neutralino.config.json` 里的 `version` 由脚本跟随 `package.json`。
- 配置里 `enableNativeAPI: false`、`nativeAllowList: []`，页面拿不到文件系统等原生能力；如需读写本地文件再显式放开。
- exe 未签名，首次运行会吃 SmartScreen 提示；要正式分发就上代码签名证书。
- WebView2 缺失的极老机器需要装 [Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)；也可改用 `--embed-resources` 之外的固定运行时方案（体积会涨到 100MB 级别，不推荐）。
- 快捷键：无浏览器的 Ctrl+T / Ctrl+W 等，页面内的空格、Enter 行为与应用内一致。
- 需要安装包（NSIS）时：`neu plugins --add @neutralinojs-contrib/builder`，在 Windows 上加 `makensis` 后出 setup.exe。
