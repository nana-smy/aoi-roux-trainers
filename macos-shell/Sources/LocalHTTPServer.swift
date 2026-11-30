import Foundation
import Network

/// 极简本地 HTTP 服务：把 bundle 里的 www 目录以 http://127.0.0.1:<port>/ 提供。
/// 之所以不用 WKURLSchemeHandler：WKWebView 的自定义 scheme 下 Web Worker 不可用，
/// 而前端有 analyzer-worker，必须走真实 http 源。
final class LocalHTTPServer {
    private let root: URL
    private let queue = DispatchQueue(label: "com.aoi.rouxtrainers.http")
    private var listener: NWListener?
    private(set) var port: UInt16 = 0

    init(root: URL) {
        self.root = root
    }

    func start() {
        do {
            let parameters = NWParameters.tcp
            parameters.allowLocalEndpointReuse = true
            parameters.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: .any)
            let listener = try NWListener(using: parameters)
            listener.newConnectionHandler = { [weak self] connection in
                self?.accept(connection)
            }
            listener.stateUpdateHandler = { state in
                if case let .failed(error) = state {
                    NSLog("LocalHTTPServer failed: \(error)")
                }
            }
            listener.start(queue: queue)
            self.listener = listener
            for _ in 0..<50 {
                if let p = listener.port, p.rawValue != 0 {
                    port = p.rawValue
                    break
                }
                usleep(100_000)
            }
        } catch {
            NSLog("LocalHTTPServer start error: \(error)")
        }
    }

    private func accept(_ connection: NWConnection) {
        connection.start(queue: queue)
        read(connection, buffer: Data())
    }

    private func read(_ connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            guard let self = self else { return }
            var accumulated = buffer
            if let data = data { accumulated.append(data) }
            if let terminator = accumulated.range(of: Data("\r\n\r\n".utf8)) {
                let head = String(decoding: accumulated[..<terminator.lowerBound], as: UTF8.self)
                self.respond(on: connection, head: head)
                return
            }
            if error != nil || isComplete {
                connection.cancel()
                return
            }
            self.read(connection, buffer: accumulated)
        }
    }

    private func respond(on connection: NWConnection, head: String) {
        let requestLine = head.split(separator: "\r\n").first.map(String.init) ?? ""
        let parts = requestLine.split(separator: " ")
        let rawPath = parts.count > 0 ? String(parts[0]) : "/"
        var path = rawPath.split(separator: "?").first.map(String.init) ?? "/"
        path = path.removingPercentEncoding ?? path
        if path.isEmpty || path == "/" { path = "/index.html" }
        if path.contains("..") { path = "/index.html" }

        let fileURL = root.appendingPathComponent(String(path.dropFirst()))
        var status = "200 OK"
        var payload = Data("404 Not Found".utf8)
        if let data = try? Data(contentsOf: fileURL) {
            payload = data
        } else {
            status = "404 Not Found"
        }
        var header = "HTTP/1.1 \(status)\r\n"
        header += "Content-Type: \(mime(for: path))\r\n"
        header += "Content-Length: \(payload.count)\r\n"
        header += "Cache-Control: no-store\r\n"
        header += "Connection: close\r\n\r\n"

        let headData = Data(header.utf8)
        connection.send(content: headData + payload, completion: .contentProcessed { _ in
            connection.cancel()
        })
    }

    private func mime(for path: String) -> String {
        switch (path as NSString).pathExtension.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js": return "application/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "ico": return "image/x-icon"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        case "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }
}
