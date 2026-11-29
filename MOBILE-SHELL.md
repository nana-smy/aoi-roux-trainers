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
- iOS 侧没有做原生壳：现有 Capacitor IPA 3.6 MB 已低于 Tauri 4.3 MB，再压空间有限，且 WKWebView 自定义
  scheme 下 Worker 有兼容风险，需在 macOS 上实测后再决定。
