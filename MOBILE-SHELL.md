# 移动端最小壳（比 Capacitor / Tauri 更小）

`android-shell/` 是一个**单 Activity + 系统 WebView** 的原生安卓工程，不引 Capacitor、不引 AndroidX。
前端产物放在 `assets/www`，通过 `WebViewClient.shouldInterceptRequest` 从 `https://appassets.local` 返回，
保持 https 源，Web Worker / localStorage 正常工作（`file://` 会禁掉 Worker）。

## 体积对照（同一份前端产物）

| 方案 | 产物 | 体积 |
| --- | --- | --- |
| 原生 WebView 最小壳 | `android-tiny.apk` | **1.7 MB** |
| Capacitor（debug，未压缩） | `app-debug.apk` | 7.3 MB |
| Tauri（android-arm64） | `android-arm64.apk` | 8.2 MB |
| 原生 WKWebView 最小壳 | `ios-tiny-unsigned.ipa` | **2.0 MB** |
| Capacitor（iOS） | `ios-unsigned.ipa` | 3.6 MB |
| Tauri（iOS） | `ios-unsigned.ipa` | 4.3 MB |

APK 内部：`classes.dex` 5.3 KB（只有一个 MainActivity，R8 裁剪后），资源 69 个文件 2.9 MB 未压缩 → 1.7 MB 压缩包。

## 构建

```bash
npm install --ignore-scripts
CI=false npm run build
node scripts/pack-neutralino.mjs      # build → resources（剔 map / 冗余字体）
node scripts/pack-android-shell.mjs   # resources → android-shell/app/src/main/assets/www
cd android-shell && gradle :app:assembleRelease
```

CI：`.github/workflows/build-mobile-shell.yml`，tag `v*-shell` 或手动 dispatch；产物用仓库内固定 keystore
（`src-tauri/mobile/android/aoi-roux-trainers.keystore.b64`）zipalign + apksigner 签名。

`applicationId` 沿用 `com.aoirouxtrainers.app`、同一签名密钥，可直接覆盖安装现有的 Capacitor/Tauri 版本，数据不清。

## 注意

- 只在 CI（Linux + Android SDK）编译过，真机运行未验证；WebView 版本过低（< 4.4 已不可能，minSdk 23）不影响。
- 无网络权限声明，纯本地资源，不需要 INTERNET。
## iOS 壳的做法

`ios-shell/` 三个 Swift 文件 + xcodegen 工程：

- `AppDelegate` / `WebViewController`：纯 UIKit + WKWebView，没有 Capacitor、没有 SwiftUI。
- `LocalHTTPServer`：用 `NWListener` 在 `127.0.0.1` 随机端口起一个极简 HTTP/1.1 服务，从 bundle 的
  `www/` 读文件返回。**故意不用 `WKURLSchemeHandler`**：自定义 scheme 下 WKWebView 禁 Worker，
  而前端有 `analyzer-worker`，必须走真实 http 源。ATS 只开 `NSAllowsLocalNetworking`，不影响外网。
- `pack-ios-shell.mjs`：resources → `App/Resources/www`，并用 `sips` 生成 1024 AppIcon。
- 产物：`AoiRouxTrainers-<ver>-ios-tiny-unsigned.ipa`，二进制仅 163 KB，整包 2.0 MB。

注意：IPA 未签名（与仓库原有 Capacitor 产物一致），装到真机需要 Sideloadly / AltStore 用你自己的证书重签；
bundle id 沿用 `com.aoirouxtrainers.app`。


## 桌面端最小壳

| 平台 | 方案 | 产物 | 体积 |
| --- | --- | --- | --- |
| Windows | Win32 + WebView2 | `win_x64-shell.exe` | **1.9 MB**（zip 1.8 MB） |
| macOS | WKWebView + 本地 HTTP | `macos-universal-shell.app.zip` | **2.2 MB**（dmg 2.6 MB） |
| Linux | Neutralino（已贴地板） | `linux-x64.deb` | 2.2 MB |

对照 Neutralino：Windows 5.1 MB → 1.9 MB，macOS 5.0 MB → 2.2 MB。

### Windows 壳（`windows-shell/`）

- `main.cpp`：Win32 窗口 + WebView2 控制器（`WebView2LoaderStatic.lib` 静态链接，不额外带 DLL）。
- 前端产物由 `scripts/pack-windows-shell.mjs` 打成 **tar + zlib(deflate 9)** 载荷（2.74 MB → 1.57 MB），
  以 RCDATA 嵌进 exe；启动时 `uncompress` 到内存 + 解析 tar，再由 winsock 在 `127.0.0.1:<随机端口>` 上吐给 WebView2。
- 走真实 http 源，`analyzer-worker` 正常；用户数据落在 `%LOCALAPPDATA%\AoiRouxTrainers\WebView2`。
- 构建：CMake + MSVC（`/MT` 静态 CRT），依赖 WebView2 nuget（1.0.2903.40）与 zlib 1.3.1 源码，均在 CI 现场拉取。
- **运行前提**：系统需装 WebView2 Runtime（Win10 1803+ 通常随 Edge 自带；Win11 一定自带）。

### macOS 壳（`macos-shell/`）

`NSWindow + WKWebView`，复用 iOS 的 `LocalHTTPServer`；xcodegen 生成工程，`ARCHS="arm64 x86_64"` 产 universal
二进制（306 KB），ad-hoc 签名（`codesign -s -`），未公证，首次打开需右键或 `xattr -dr com.apple.quarantine`。
