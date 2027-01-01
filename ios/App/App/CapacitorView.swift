import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        PaperViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

// 起動画面とアプリの画面の間で、地の色が白や黒に一瞬変わらないようにする。
// capacitor.config.json の backgroundColor は明・暗を分けられないので、ここで塗る。
// Paper の色は style.css の --paper と同じ（変えるときは両方直す）
final class PaperViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        let paper = UIColor(named: "Paper") ?? .systemBackground
        webView?.isOpaque = false // true のままだと、ページが出るまで白く塗られる
        webView?.backgroundColor = paper
        webView?.scrollView.backgroundColor = paper
        webView?.underPageBackgroundColor = paper
    }
}
