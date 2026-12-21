// Lines as a Mac app: one window on the Next server that com.hiitsmax.lines-next keeps running on this Mac.
// No Tailscale: app/api lets in requests that come straight to 127.0.0.1. Build: scripts/mac/build.sh
import Cocoa
import WebKit

let home = URL(string: "http://127.0.0.1:\(ProcessInfo.processInfo.environment["LINES_PORT"] ?? "8797")/")!

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
  let web = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
  var window: NSWindow!

  func applicationDidFinishLaunching(_ n: Notification) {
    NSApp.mainMenu = menu()
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.title = "Lines"
    window.appearance = NSAppearance(named: .darkAqua)
    window.backgroundColor = NSColor(red: 14 / 255, green: 16 / 255, blue: 18 / 255, alpha: 1)
    window.center()
    window.setFrameAutosaveName("Lines")
    web.navigationDelegate = self
    web.uiDelegate = self
    web.underPageBackgroundColor = window.backgroundColor
    // No bounce at the page's ends: WebKit moves the fixed app bar with it, and the page's own
    // overscroll-behavior: none stops the trackpad from scrolling at all in WebKit.
    // ponytail: a private WebKit switch (_WKRectEdgeNone = 0); if WebKit drops it, the page just bounces again.
    let rubber = NSSelectorFromString("_setRubberBandingEnabled:")
    if web.responds(to: rubber) {
      typealias Edges = @convention(c) (AnyObject, Selector, UInt) -> Void
      unsafeBitCast(web.method(for: rubber), to: Edges.self)(web, rubber, 0)
    }
    window.contentView = web
    web.load(URLRequest(url: home))
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }

  // Links to other sites open in the default browser.
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let u = a.request.url, u.host != home.host || u.port != home.port else { return decisionHandler(.allow) }
    NSWorkspace.shared.open(u)
    decisionHandler(.cancel)
  }
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
    if let u = a.request.url { NSWorkspace.shared.open(u) }
    return nil
  }

  // Server not up yet (login, restart): try again.
  func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { w.load(URLRequest(url: home)) }
  }

  // confirm() in Settings › Identities.
  func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
    let a = NSAlert()
    a.messageText = m
    a.addButton(withTitle: "OK")
    a.addButton(withTitle: "Cancel")
    completionHandler(a.runModal() == .alertFirstButtonReturn)
  }

  @objc func reload() { web.load(URLRequest(url: home)) }

  // Without an Edit menu, ⌘C/⌘V/⌘Z do not reach the page.
  func menu() -> NSMenu {
    func item(_ t: String, _ s: Selector?, _ k: String, _ target: AnyObject? = nil) -> NSMenuItem {
      let i = NSMenuItem(title: t, action: s, keyEquivalent: k)
      i.target = target
      return i
    }
    func sub(_ t: String, _ items: [NSMenuItem]) -> NSMenuItem {
      let m = NSMenu(title: t)
      items.forEach(m.addItem)
      let i = NSMenuItem(title: t, action: nil, keyEquivalent: "")
      i.submenu = m
      return i
    }
    let bar = NSMenu()
    bar.addItem(sub("Lines", [item("Hide Lines", #selector(NSApplication.hide(_:)), "h"),
                              item("Quit Lines", #selector(NSApplication.terminate(_:)), "q")]))
    bar.addItem(sub("Edit", [item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "Z"), .separator(),
                             item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"),
                             item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a")]))
    bar.addItem(sub("View", [item("Reload", #selector(reload), "r", self),
                             item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f")]))
    bar.addItem(sub("Window", [item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
                               item("Close", #selector(NSWindow.performClose(_:)), "w")]))
    bar.items.last?.submenu.map { NSApp.windowsMenu = $0 }
    return bar
  }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.run()
