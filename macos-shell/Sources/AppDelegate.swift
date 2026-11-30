import Cocoa
import WebKit

@main
final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var server: LocalHTTPServer?

    func applicationDidFinishLaunching(_ notification: Notification) {
        let rect = NSRect(x: 0, y: 0, width: 1200, height: 800)
        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Aoi Roux Trainers"
        window.minSize = NSSize(width: 900, height: 600)
        window.center()

        let configuration = WKWebViewConfiguration()
        configuration.preferences.setValue(true, forKey: "developerExtrasEnabled")
        webView = WKWebView(frame: rect, configuration: configuration)
        webView.autoresizingMask = [.width, .height]
        window.contentView = webView
        window.makeKeyAndOrderFront(nil)

        // www 在 app bundle 的 Resources/www，走 127.0.0.1 随机端口，保证是真 http 源（Worker 可用）
        guard let root = Bundle.main.url(forResource: "www", withExtension: nil) else {
            NSLog("www 资源缺失")
            return
        }
        let server = LocalHTTPServer(root: root)
        server.start()
        self.server = server
        if server.port != 0, let url = URL(string: "http://127.0.0.1:\(server.port)/index.html") {
            webView.load(URLRequest(url: url))
        } else {
            NSLog("本地 HTTP 服务未启动")
        }

        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }
}
