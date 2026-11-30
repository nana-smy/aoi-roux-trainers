#define WIN32_LEAN_AND_MEAN
#define _CRT_SECURE_NO_WARNINGS

#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shlobj.h>
#include <objbase.h>
#include <oleauto.h>

#include <algorithm>
#include <cstring>
#include <string>
#include <vector>
#include <map>
#include <thread>
#include <mutex>

#include "WebView2.h"
#include "miniz.h"
#include "resource.h"

#pragma comment(lib, "ws2_32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "shlwapi.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "oleaut32.lib")
#pragma comment(lib, "version.lib")

// 前端产物：以 zip 形式嵌进 exe 的 RCDATA（deflate 压缩），启动时解到内存再按需吐给 WebView2。
static std::map<std::string, std::vector<unsigned char>> g_files;
static int g_port = 0;
static HWND g_hwnd = nullptr;
static ICoreWebView2Controller* g_controller = nullptr;
static ICoreWebView2* g_webview = nullptr;

static std::vector<unsigned char> LoadResourceBytes(int id) {
    HRSRC res = FindResourceW(nullptr, MAKEINTRESOURCEW(id), RT_RCDATA);
    if (!res) return {};
    HGLOBAL handle = LoadResource(nullptr, res);
    if (!handle) return {};
    const void* data = LockResource(handle);
    DWORD size = SizeofResource(nullptr, res);
    return std::vector<unsigned char>(static_cast<const unsigned char*>(data),
                                      static_cast<const unsigned char*>(data) + size);
}

static bool ParseTar(const std::vector<unsigned char>& tar) {
    size_t pos = 0;
    while (pos + 512 <= tar.size()) {
        const unsigned char* head = tar.data() + pos;
        std::string name(reinterpret_cast<const char*>(head), 100);
        size_t nul = name.find('\0');
        if (nul != std::string::npos) name.resize(nul);
        if (name.empty()) break;  // tar 结束块

        size_t size = 0;
        for (int i = 124; i < 136 && head[i]; ++i) {
            if (head[i] < '0' || head[i] > '7') break;
            size = size * 8 + static_cast<size_t>(head[i] - '0');
        }
        char type = static_cast<char>(head[156]);
        size_t dataStart = pos + 512;
        if ((type == '0' || type == '\0') && dataStart + size <= tar.size()) {
            std::vector<unsigned char> file(tar.begin() + dataStart, tar.begin() + dataStart + size);
            if (!name.empty() && name[0] != '/') name = "/" + name;
            g_files[name] = std::move(file);
        }
        pos = dataStart + ((size + 511) / 512) * 512;
    }
    return !g_files.empty();
}

static void UnpackResources() {
    std::vector<unsigned char> payload = LoadResourceBytes(IDR_WWW);
    if (payload.size() < 8) {
        MessageBoxW(nullptr, L"内嵌资源缺失", L"Aoi Roux Trainers", MB_ICONERROR);
        ExitProcess(1);
    }
    uint64_t tarSize = 0;
    memcpy(&tarSize, payload.data(), sizeof(tarSize));

    std::vector<unsigned char> tar(static_cast<size_t>(tarSize));
    mz_ulong destLen = static_cast<mz_ulong>(tarSize);
    int rc = mz_uncompress(tar.data(), &destLen, payload.data() + 8,
                           static_cast<mz_ulong>(payload.size() - 8));
    if (rc != MZ_OK || destLen != tarSize) {
        MessageBoxW(nullptr, L"内嵌资源解压失败", L"Aoi Roux Trainers", MB_ICONERROR);
        ExitProcess(1);
    }
    if (!ParseTar(tar)) {
        MessageBoxW(nullptr, L"内嵌资源解析失败", L"Aoi Roux Trainers", MB_ICONERROR);
        ExitProcess(1);
    }
}

static std::string PercentDecode(const std::string& in) {
    std::string out;
    out.reserve(in.size());
    for (size_t i = 0; i < in.size(); ++i) {
        if (in[i] == '%' && i + 2 < in.size()) {
            auto hex = [](char c) -> int {
                if (c >= '0' && c <= '9') return c - '0';
                if (c >= 'a' && c <= 'f') return c - 'a' + 10;
                if (c >= 'A' && c <= 'F') return c - 'A' + 10;
                return -1;
            };
            int hi = hex(in[i + 1]), lo = hex(in[i + 2]);
            if (hi >= 0 && lo >= 0) {
                out.push_back(static_cast<char>(hi * 16 + lo));
                i += 2;
                continue;
            }
        }
        out.push_back(in[i]);
    }
    return out;
}

static const char* MimeOf(const std::string& path) {
    auto endsWith = [&](const char* ext) {
        size_t n = strlen(ext);
        return path.size() >= n && _stricmp(path.c_str() + path.size() - n, ext) == 0;
    };
    if (endsWith(".html") || endsWith(".htm")) return "text/html; charset=utf-8";
    if (endsWith(".js")) return "application/javascript; charset=utf-8";
    if (endsWith(".css")) return "text/css; charset=utf-8";
    if (endsWith(".json") || endsWith(".webmanifest")) return "application/json; charset=utf-8";
    if (endsWith(".svg")) return "image/svg+xml";
    if (endsWith(".png")) return "image/png";
    if (endsWith(".jpg") || endsWith(".jpeg")) return "image/jpeg";
    if (endsWith(".ico")) return "image/x-icon";
    if (endsWith(".woff2")) return "font/woff2";
    if (endsWith(".woff")) return "font/woff";
    if (endsWith(".txt")) return "text/plain; charset=utf-8";
    return "application/octet-stream";
}

static void SendAll(SOCKET sock, const char* data, size_t size) {
    size_t sent = 0;
    while (sent < size) {
        int n = send(sock, data + sent, static_cast<int>(size - sent), 0);
        if (n <= 0) return;
        sent += static_cast<size_t>(n);
    }
}

static DWORD WINAPI ConnectionThread(LPVOID param) {
    SOCKET sock = static_cast<SOCKET>(reinterpret_cast<ULONG_PTR>(param));
    std::string request;
    char buffer[4096];
    while (request.find("\r\n\r\n") == std::string::npos && request.size() < 65536) {
        int n = recv(sock, buffer, sizeof(buffer), 0);
        if (n <= 0) break;
        request.append(buffer, static_cast<size_t>(n));
    }
    std::string path = "/index.html";
    if (!request.empty()) {
        size_t space1 = request.find(' ');
        if (space1 != std::string::npos) {
            size_t space2 = request.find(' ', space1 + 1);
            if (space2 != std::string::npos) {
                path = request.substr(space1 + 1, space2 - space1 - 1);
            }
        }
    }
    size_t query = path.find('?');
    if (query != std::string::npos) path = path.substr(0, query);
    path = PercentDecode(path);
    if (path.empty() || path == "/") path = "/index.html";

    auto it = g_files.find(path);
    std::string header;
    if (it != g_files.end()) {
        header = "HTTP/1.1 200 OK\r\nContent-Type: " + std::string(MimeOf(path)) +
                 "\r\nContent-Length: " + std::to_string(it->second.size()) +
                 "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
        SendAll(sock, header.data(), header.size());
        if (!it->second.empty()) {
            SendAll(sock, reinterpret_cast<const char*>(it->second.data()), it->second.size());
        }
    } else {
        const char* body = "404 Not Found";
        header = "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: " +
                 std::to_string(strlen(body)) + "\r\nConnection: close\r\n\r\n" + body;
        SendAll(sock, header.data(), header.size());
    }
    shutdown(sock, SD_BOTH);
    closesocket(sock);
    return 0;
}

static bool StartLocalServer() {
    WSADATA wsa{};
    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) return false;

    SOCKET listener = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (listener == INVALID_SOCKET) return false;

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = 0;
    if (bind(listener, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0) return false;
    if (listen(listener, SOMAXCONN) != 0) return false;

    sockaddr_in actual{};
    int len = sizeof(actual);
    if (getsockname(listener, reinterpret_cast<sockaddr*>(&actual), &len) != 0) return false;
    g_port = ntohs(actual.sin_port);

    std::thread([listener]() {
        while (true) {
            SOCKET client = accept(listener, nullptr, nullptr);
            if (client == INVALID_SOCKET) break;
            HANDLE thread = CreateThread(nullptr, 0, ConnectionThread,
                                         reinterpret_cast<LPVOID>(static_cast<ULONG_PTR>(client)), 0, nullptr);
            if (thread) CloseHandle(thread);
        }
    }).detach();
    return true;
}

// ---------------- WebView2 ----------------

class EnvHandler : public ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler {
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        *ppv = nullptr;
        if (riid == IID_IUnknown || riid == __uuidof(ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler)) {
            *ppv = this;
            AddRef();
            return S_OK;
        }
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return static_cast<ULONG>(InterlockedIncrement(&ref_)); }
    ULONG STDMETHODCALLTYPE Release() override {
        LONG value = InterlockedDecrement(&ref_);
        if (value == 0) delete this;
        return static_cast<ULONG>(value);
    }
    HRESULT STDMETHODCALLTYPE Invoke(HRESULT result, ICoreWebView2Environment* env) override;

private:
    LONG ref_ = 1;
};

class ControllerHandler : public ICoreWebView2CreateCoreWebView2ControllerCompletedHandler {
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        *ppv = nullptr;
        if (riid == IID_IUnknown || riid == __uuidof(ICoreWebView2CreateCoreWebView2ControllerCompletedHandler)) {
            *ppv = this;
            AddRef();
            return S_OK;
        }
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return static_cast<ULONG>(InterlockedIncrement(&ref_)); }
    ULONG STDMETHODCALLTYPE Release() override {
        LONG value = InterlockedDecrement(&ref_);
        if (value == 0) delete this;
        return static_cast<ULONG>(value);
    }
    HRESULT STDMETHODCALLTYPE Invoke(HRESULT result, ICoreWebView2Controller* controller) override;

private:
    LONG ref_ = 1;
};

HRESULT EnvHandler::Invoke(HRESULT result, ICoreWebView2Environment* env) {
    if (FAILED(result) || !env) {
        MessageBoxW(nullptr, L"WebView2 运行时初始化失败，请确认已安装 WebView2 Runtime", L"Aoi Roux Trainers", MB_ICONERROR);
        return result;
    }
    env->CreateCoreWebView2Controller(g_hwnd, new ControllerHandler());
    return S_OK;
}

HRESULT ControllerHandler::Invoke(HRESULT result, ICoreWebView2Controller* controller) {
    if (FAILED(result) || !controller) {
        MessageBoxW(nullptr, L"WebView2 控制器创建失败", L"Aoi Roux Trainers", MB_ICONERROR);
        return result;
    }
    g_controller = controller;
    g_controller->AddRef();
    g_controller->get_CoreWebView2(&g_webview);
    RECT bounds;
    GetClientRect(g_hwnd, &bounds);
    g_controller->put_Bounds(bounds);

    wchar_t url[128];
    swprintf_s(url, L"http://127.0.0.1:%d/index.html", g_port);
    g_webview->Navigate(url);
    return S_OK;
}

static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wparam, LPARAM lparam) {
    switch (msg) {
    case WM_SIZE:
        if (g_controller) {
            RECT bounds;
            GetClientRect(hwnd, &bounds);
            g_controller->put_Bounds(bounds);
        }
        return 0;
    case WM_DESTROY:
        if (g_webview) { g_webview->Release(); g_webview = nullptr; }
        if (g_controller) { g_controller->Release(); g_controller = nullptr; }
        PostQuitMessage(0);
        return 0;
    default:
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }
}

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR, int) {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

    UnpackResources();
    if (!StartLocalServer()) {
        MessageBoxW(nullptr, L"本地 HTTP 服务启动失败", L"Aoi Roux Trainers", MB_ICONERROR);
        return 1;
    }

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.style = CS_HREDRAW | CS_VREDRAW;
    wc.lpfnWndProc = WndProc;
    wc.hInstance = instance;
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    wc.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(IDI_ICON));
    wc.hIconSm = wc.hIcon;
    wc.lpszClassName = L"AoiRouxTrainersShell";
    RegisterClassExW(&wc);

    g_hwnd = CreateWindowExW(0, wc.lpszClassName, L"Aoi Roux Trainers",
                             WS_OVERLAPPEDWINDOW, CW_USEDEFAULT, CW_USEDEFAULT, 1200, 800,
                             nullptr, nullptr, instance, nullptr);
    if (!g_hwnd) return 1;

    ShowWindow(g_hwnd, SW_SHOW);
    UpdateWindow(g_hwnd);

    wchar_t dataDir[MAX_PATH];
    if (SUCCEEDED(SHGetFolderPathW(nullptr, CSIDL_LOCAL_APPDATA, nullptr, 0, dataDir))) {
        wcscat_s(dataDir, L"\\AoiRouxTrainers\\WebView2");
        CreateDirectoryW(dataDir, nullptr);
    } else {
        dataDir[0] = 0;
    }

    HRESULT hr = CreateCoreWebView2EnvironmentWithOptions(
        nullptr, dataDir[0] ? dataDir : nullptr, nullptr, new EnvHandler());
    if (FAILED(hr)) {
        MessageBoxW(nullptr, L"WebView2 环境创建失败，请安装 WebView2 Runtime", L"Aoi Roux Trainers", MB_ICONERROR);
        return 1;
    }

    MSG msg;
    while (GetMessageW(&msg, nullptr, 0, 0)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    CoUninitialize();
    return 0;
}
