import XCTest

// シミュレータに入れたアプリを外から動かして、Windowsでは確かめられない所だけを見る。
// アプリ本体のプロジェクト（App.xcodeproj）を汚さないように、別のプロジェクトに分けてある。
// 画面の文字で部品を探すので、public/index.html や app-ios/ の文を変えたら、ここも直す
class JikulogCase: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "io.github.kurodanaoki.jikulog")
    let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard") // ホーム画面、通知、許可の小窓は、アプリではなくiPhone側が出す
    let slow: TimeInterval = 60 // クラウドのMacは、起動した直後がとても遅い

    override func setUp() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(ja)", "-AppleLocale", "ja_JP"]
        app.launch()
        XCTAssertTrue(link("選考").waitForExistence(timeout: slow), "最初の画面が出ない")
    }

    override func tearDown() {
        keep("終わったときの画面") // 失敗したときに、何が出ていたかを見る
        if (testRun?.failureCount ?? 0) > 0 { // 部品の名前が違って失敗したとき、本当の名前を調べるため
            let names = XCTAttachment(string: app.debugDescription + "\n\n" + phone.debugDescription)
            names.name = "部品の一覧"
            names.lifetime = .keepAlways
            add(names)
        }
    }

    func link(_ label: String) -> XCUIElement {
        // 「予定」は件数が付いて「予定 3」のように読まれることがある
        app.webViews.links.matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
    }

    func text(_ label: String) -> XCUIElement {
        app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    // 飾りの絵が真ん中にある部品は、画面では押せても「押せない」と判定されることがある（件数の付いた「予定」のタブ）。
    // そのときは、指と同じように場所で押す。本当に押せたかは、呼んだ側が次の画面で確かめる
    func press(_ part: XCUIElement) {
        if part.isHittable { part.tap() } else { part.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
    }

    func keep(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

final class UITests: JikulogCase {
    func test0a_見本を入れて全部のタブを開く() {
        addSamples()
        keep("0 見本 選考")
        // それぞれの画面にしかない文で、本当に移ったかを見る
        for (tab, sign) in [("予定", "これから"), ("ES", "学生時代に最も力を入れたこと"), ("軸", "会社くらべ"), ("選考", "今週")] {
            press(link(tab))
            XCTAssertTrue(text(sign).waitForExistence(timeout: slow), "「\(tab)」を押しても画面が変わらない")
            sleep(1)
            keep("0 見本 \(tab)")
        }
    }

    func test0b_iPhoneのカレンダーに入る() {
        addSamples()
        openSampleCompany()
        press(app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS '一次面接'")).firstMatch)
        let calendar = app.webViews.buttons["iPhoneのカレンダーに入れる"].firstMatch
        XCTAssertTrue(calendar.waitForExistence(timeout: slow), "カレンダーのボタンがない")
        sleep(1)
        keep("0 予定の窓")
        if !calendar.isHittable { app.webViews.firstMatch.swipeUp() } // 「保存」の下に隠れているとき。場所で押すと「保存」を押してしまう
        calendar.tap()
        // 追加画面のボタンは、iOSの版や言葉で名前が変わる。キーボードの「完了」と間違えないよう、上の帯の中だけを探す
        let add = app.navigationBars.buttons.matching(NSPredicate(format: "label IN {'追加', 'Add', '完了', 'Done'}")).firstMatch
        let shown = add.waitForExistence(timeout: slow)
        sleep(2)
        keep("0 カレンダーの追加画面")
        XCTAssertTrue(shown, "カレンダーの追加画面が出ない")
        press(add)
        XCTAssertTrue(text("カレンダーに入れました").waitForExistence(timeout: slow), "カレンダーに入ったと出ない")
        keep("0 カレンダーに入れた後")
    }

    // 済みにすると「直した見本」になり、消す前にiPhoneの小窓で確かめる
    func test0c_直した見本は確かめてから消す() {
        addSamples()
        openSampleCompany()
        press(app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == '一次面接を済みにする'")).firstMatch)
        sleep(2)
        keep("0 済みにした後")
        press(link("記録と設定"))
        let erase = app.webViews.buttons["見本を消す"].firstMatch
        XCTAssertTrue(erase.waitForExistence(timeout: slow), "「見本を消す」がない")
        erase.tap() // 画面の外にあるので、場所では押せない。tap は見える所まで動かしてから押す
        let yes = app.alerts.buttons["消す"].firstMatch
        XCTAssertTrue(yes.waitForExistence(timeout: slow), "確認の小窓が出ない")
        keep("0 確認の小窓")
        yes.tap()
        XCTAssertTrue(text("見本を消しました").waitForExistence(timeout: slow), "見本が消えない")
    }

    private func addSamples() {
        press(link("選考"))
        let start = app.webViews.buttons["見本で試す"].firstMatch
        if start.waitForExistence(timeout: 5) { start.tap() } // 前の試験で入れた見本が残っていれば、ボタンは出ない
        XCTAssertTrue(text("みほん電機").waitForExistence(timeout: slow), "見本が入らない")
    }

    private func openSampleCompany() {
        press(app.webViews.links.matching(NSPredicate(format: "label CONTAINS 'みほんソフトウェア'")).firstMatch)
        XCTAssertTrue(text("面接記録").waitForExistence(timeout: slow), "見本の会社のページが開かない")
        sleep(1)
        keep("0 見本 会社")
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
            press(link(tab))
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
        // 端末の言葉によって文字が変わる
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
}

// UITests の後に、ios/UITests/seed.mjs で記録を置いてから動かす。通知の許可は test3 で済んでいる
final class NoticeTests: JikulogCase {
    func test_壊れた記録から開き_閉じた後の通知を押すと会社が開く() {
        let name = "通知の試験社"
        XCTAssertTrue(text(name).waitForExistence(timeout: slow), "片方が切れた記録から、もう片方で開けない")
        keep("8 切れた記録から開いた後")
        sleep(8) // 知らせを入れ終わるのを待つ
        app.terminate()

        // 知らせは、記録を置いてから6〜7分後に来る。上に出ている間に見つからなければ、通知の一覧から押す
        let notice = phone.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", name)).firstMatch
        if !notice.waitForExistence(timeout: 540) {
            let top = phone.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.005))
            top.press(forDuration: 0.1, thenDragTo: phone.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.8)))
            keep("9 通知の一覧")
            XCTAssertTrue(notice.waitForExistence(timeout: 20), "アプリを閉じた後に、通知が来ない")
        }
        keep("9 届いた通知")
        notice.tap()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: slow), "通知を押してもアプリが開かない")
        // 「面接記録」は会社のページにしかない
        XCTAssertTrue(text("面接記録").waitForExistence(timeout: slow), "通知を押しても会社のページが開かない")
        XCTAssertTrue(text(name).exists)
        keep("10 通知から開いた会社")
    }
}
