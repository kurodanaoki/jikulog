import XCTest

// シミュレータに入れたアプリを外から動かして、Windowsでは確かめられない所だけを見る。
// アプリ本体のプロジェクト（App.xcodeproj）を汚さないように、別のプロジェクトに分けてある。
// 画面の文字で部品を探すので、public/index.html や app-ios/ の文を変えたら、ここも直す
final class UITests: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "io.github.kurodanaoki.jikulog")
    private let slow: TimeInterval = 60 // クラウドのMacは、起動した直後がとても遅い

    override func setUp() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(ja)", "-AppleLocale", "ja_JP"]
        app.launch()
        XCTAssertTrue(link("選考").waitForExistence(timeout: slow), "最初の画面が出ない")
    }

    override func tearDown() {
        keep("終わったときの画面") // 失敗したときに、何が出ていたかを見る
    }

    func test1_足した会社は閉じて開き直しても残る() {
        keep("1 最初の画面")
        let name = addCompany()
        keep("2 会社を足した後")
        app.terminate()
        app.launch()
        XCTAssertTrue(link("選考").waitForExistence(timeout: slow))
        link("選考").tap()
        XCTAssertTrue(text(name).waitForExistence(timeout: slow), "開き直したら会社が消えた")
        keep("3 開き直した後")
        for tab in ["予定", "ES", "さがす", "軸"] {
            link(tab).tap()
            sleep(2)
            keep("4 \(tab)")
        }
    }

    func test2_書き出すと共有の画面が出る() {
        _ = addCompany()
        link("記録と設定").tap()
        let export = app.webViews.buttons["書き出す"].firstMatch
        XCTAssertTrue(export.waitForExistence(timeout: slow))
        export.tap()
        // 共有の画面の名前は iOS の版で変わるので、知られている名前のどれかが出ればよい
        let sheet = app.descendants(matching: .any).matching(NSPredicate(
            format: "identifier IN {'ActivityListView', 'UIActivityContentView', 'ShareSheet.RemoteContainerView'}")).firstMatch
        XCTAssertTrue(sheet.waitForExistence(timeout: slow), "共有の画面が出ない")
        sleep(3)
        keep("5 共有の画面")
    }

    func test3_通知を入れるとiPhoneの許可がたずねられる() {
        link("記録と設定").tap()
        // 選ばれているかを持つボタンは、iOSの版によってボタンともスイッチとも読まれるので、種類は問わない
        let on = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == '知らせる'")).firstMatch
        XCTAssertTrue(on.waitForExistence(timeout: slow), "通知を入れる所が見つからない")
        on.tap()
        // 許可の小窓はアプリではなくiPhone側が出す。端末の言葉によって文字が変わる
        let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = phone.alerts.buttons.matching(NSPredicate(format: "label IN {'許可', 'Allow'}")).firstMatch
        XCTAssertTrue(allow.waitForExistence(timeout: slow), "通知の許可がたずねられない")
        keep("6 通知の許可")
        allow.tap()
        sleep(2)
        keep("7 許可した後")
    }

    // 会社を1社足して、その名前を返す。同じ名前だと確かめる文が出るので、毎回変える
    private func addCompany() -> String {
        let name = "TEST \(Int(Date().timeIntervalSince1970) % 1_000_000)"
        link("選考").tap()
        let add = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS '会社を追加'")).firstMatch
        XCTAssertTrue(add.waitForExistence(timeout: slow), "「会社を追加」がない")
        add.tap()
        let field = app.webViews.textFields["会社名"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: slow), "会社名の欄がない")
        field.tap()
        field.typeText(name)
        keep("会社の入力中") // キーボードで欄や「保存」が隠れていないかを見る
        let save = app.webViews.buttons["保存"].firstMatch
        XCTAssertTrue(save.waitForExistence(timeout: slow))
        save.tap()
        XCTAssertTrue(text(name).waitForExistence(timeout: slow), "足した会社が出ない")
        return name
    }

    private func link(_ label: String) -> XCUIElement {
        // 「予定」は件数が付いて「予定 3」のように読まれることがある
        app.webViews.links.matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
    }

    private func text(_ label: String) -> XCUIElement {
        app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    private func keep(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
