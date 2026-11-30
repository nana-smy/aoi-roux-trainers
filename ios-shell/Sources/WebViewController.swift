import UIKit
import WebKit

final class WebViewController: UIViewController {
    private var webView: WKWebView!
    private var server: LocalHTTPServer?

    override func loadView() {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true

        let webView = WKWebView(frame: .zero, configuration: configuration)
        if #available(iOS 16.4, *) {
            webView.isInspectable = true
        }
        self.webView = webView
        self.view = webView
    }

    override func viewDidLoad() {
        super.viewDidLoad()

        // www 目录里是打包好的前端产物（bundle 内 App/Resources/www）
        guard let root = Bundle.main.url(forResource: "www", withExtension: nil) else {
            NSLog("WebViewController: www 资源缺失")
            return
        }
        let server = LocalHTTPServer(root: root)
        server.start()
        self.server = server

        guard server.port != 0 else {
            NSLog("WebViewController: 本地 HTTP 服务未启动")
            return
        }
        let url = URL(string: "http://127.0.0.1:\(server.port)/index.html")!
        webView.load(URLRequest(url: url))
    }

    override var prefersStatusBarHidden: Bool { false }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
    }
}
