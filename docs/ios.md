# iPhone版をApp Storeに出すまで

Windowsだけで進める手順。組み立てはクラウドのMac（GitHub Actions と Codemagic）がする。
画面の名前は2027年1月1日に公式ページで確かめた。ログインした後の画面はまだ見ていないので、少し違うことがある。

## 先に知っておくこと

**お金がかかる所は1つ。** Apple Developer Program が年99ドル（日本円は登録の画面で出る。約1万3千円）。毎年かかり、審査に落ちても戻らない。
GitHub Actions は公開のリポジトリなら無料。Codemagic は個人のアカウントなら月250分まで無料（チームを作ると無料の分が付かない）。

**本名が公開される。** 個人で登録すると、App Storeの「販売元」に本名がローマ字で出る。ニックネームや屋号にはできない。問い合わせ先（サポートのページ）も誰でも見られる。

**鍵は、どこにも貼らない。** 手順の途中で `.p8`（APIキー）と `.p12`（証明書）というファイルとパスワードを受け取る。持っている人は、あなたの名前でアプリを送れる。

- 置いてよいのは、自分のPCと Codemagic の画面だけ
- GitHub、AIとのチャット、メール、LINE、スクリーンショットには出さない
- このリポジトリのフォルダにも入れない（公開されているので、うっかり送ると誰でも見られる）
- もれたと思ったら、すぐ App Store Connect の「ユーザとアクセス」→「統合」で、そのキーを無効化する

**あなたにしかできないこと。** 登録と支払い、規約への同意、本人確認、鍵を作って Codemagic に入れること、問い合わせ先を決めること、実機で試すこと、審査に出すボタンを押すこと。

**iPhoneが要る。** 出す前に、実機で試す必要がある。TestFlightで試すだけなら、このアプリは iOS 16 以上。登録の本人確認に Apple Developer アプリを使う場合は、iOS 26 以上。借りてもよいが、アプリの中で支払うと持ち主に請求が行くおそれがあるので、支払いの前に請求先を見る。

## 0. お金を払う前に済ませること

1. `ios-app` を GitHub に送り、リポジトリの「Actions」→「iPhone版の試し組み」が緑になるのを待つ
   - 下の「Artifacts」から `screens-…` を落とすと、シミュレータの画面と、起動したときの動画が見られる
   - 何も動かずに15分で取り消されたときは、GitHub側のMacが足りていない。自動で1回だけ並び直し、`sim-again` が緑なら合格としてよい。それもだめなら時間をおいて「Re-run failed jobs」を押す（[GitHubの不具合の報告](https://github.com/actions/runner-images/issues/15616)）
   - 「Run workflow」のボタンは、`ios.yml` が `main` にも入ると出る
2. 問い合わせ先を決めて、`public/contact.js` に入れる。空のままだと、送る用の組み立ては途中で止まる
3. `ios-app` を `main` に取り込んで、ポリシーとサポートのページを公開する。Web版が公開されるのは `main` だけなので、これをしないとページが開けず、審査に落ちる
   - GitHubのリポジトリで「Pull requests」→「New pull request」。「base」を `main`、「compare」を `ios-app` にして「Create pull request」
   - 「テストと公開」が緑になったら「Merge pull request」を押す
   - 「Actions」で、`main` の「テストと公開」も緑になると公開される
   - 問い合わせ先やポリシーを後で変えたときも、`ios-app` を直してから、もう一度同じように取り込む
4. ログインしていないブラウザで、[ポリシー](https://kurodanaoki.github.io/jikulog/privacy.html)と[サポート](https://kurodanaoki.github.io/jikulog/support.html)が開けることを確かめる。サポートに「準備中」と出ていたら、2 か 3 が済んでいない

## 1. Apple Developer Program に登録する（有料）

1. Apple Account の2ファクタ認証を入れ、姓名を本名にしておく
2. [登録のページ](https://developer.apple.com/jp/programs/enroll/)から「個人」で進む。氏名は半角のローマ字で入れる
3. カードは**本人名義**のもの。他人の名義だと止められ、身分証の写しを求められる
4. 完了のメールを待つ。数日かかった人もいるので、出したい日から余裕をとる

日本からはWebだけでも登録できると書かれているが、途中で Apple Developer アプリでの本人確認を求められることがある。
くわしく：[プログラムへの登録](https://developer.apple.com/jp/support/enrollment/)

## 2. アプリのID（Bundle ID）を登録する

1. [証明書、ID、プロファイル](https://developer.apple.com/account/resources/identifiers/list)で「Identifiers」→「＋」
2. 「App IDs」→「App」と進む
3. Description に `Jikulog`、「Explicit」を選んで Bundle ID に `io.github.kurodanaoki.jikulog`
4. 機能（Capabilities）には何もチェックを足さない。端末の中だけの通知とカレンダーには要らない
5. 「Continue」→「Register」

**Bundle ID は、一度アプリを送ると変えられない。** 1文字ずつ確かめる。
くわしく：[アプリIDを登録する](https://developer.apple.com/jp/help/account/identifiers/register-an-app-id/)

## 3. App Store Connect にアプリの枠を作る

1. [App Store Connect](https://appstoreconnect.apple.com/) に入る。契約の知らせが出ていたら、読んで同意する
2. 「アプリ」→「＋」→「新規アプリ」
3. 入れる中身は [store/app-store-connect.md](../store/app-store-connect.md) の「新規Appを作る画面」を写す
4. アプリ名がほかの人に使われていると作れない。そのときは名前だけを変える

くわしく：[新規アプリの追加](https://developer.apple.com/jp/help/app-store-connect/create-an-app-record/add-a-new-app/)

## 4. APIキーを作る（`.p8`）

Codemagic が、あなたの代わりに App Store Connect へアプリを送るための鍵。

1. App Store Connect の「ユーザとアクセス」→「統合」→「App Store Connect API」
2. 初めてのときは「Request Access」を押し、規約に同意する
3. 「Team Keys」でキーを作る。名前は `codemagic`、アクセスは「App Manager」
4. `.p8` をダウンロードする。**落とせるのは1回だけ**
5. 「Issuer ID」と「Key ID」を控える

くわしく：[App Store Connect API](https://developer.apple.com/jp/help/app-store-connect/get-started/app-store-connect-api/)

## 5. Codemagic を用意する

[Codemagic](https://codemagic.io/signup) に GitHub で登録する。**チームは作らない**（無料の分がなくなる）。
GitHub から見せるリポジトリは、「Only select repositories」でこのアプリのものだけにする。

### アプリをつなぐ
「Add application」→ GitHub → このリポジトリを選ぶ。

### APIキーを入れる
個人の設定の「Integrations」→「Developer Portal」→「Manage keys」→「Add key」。
呼び名は **`jikulog`**（`codemagic.yaml` がこの名前で探す）。Issuer ID と Key ID を入れ、`.p8` を選ぶ。

### 証明書を作る（`.p12`）
「codemagic.yaml settings」→「Code signing identities」→「iOS certificates」。

1. 「Generate certificate」を押し、種類は「Apple Distribution」
2. できたらすぐにファイルを落とし、表示されたパスワードを控える。**これも1回だけ**
3. 同じ画面の「アップロード」側で、落としたファイルとパスワードを入れ直す

この証明書は3枚までしか作れない。うまくいかなくても、何度も作り直さない。
権限が足りないと出たら、4 に戻って「Admin」のキーを作り直す。

### プロファイルを作る
「このアプリを、この証明書で、App Storeに送ってよい」という書類。

1. Apple の[プロファイルの画面](https://developer.apple.com/account/resources/profiles/list)で「＋」
2. 「Distribution」の「App Store Connect」を選ぶ
3. App ID は 2 で登録したもの、証明書は今作ったもの。名前は `jikulog appstore`
4. Codemagic の「iOS provisioning profiles」→「Fetch profiles」で取り込む。「Certificate」に緑の印が付けば、証明書と合っている

くわしく：[Codemagicの署名の説明](https://docs.codemagic.io/yaml-code-signing/signing-ios/)、[プロファイルの作成](https://developer.apple.com/jp/help/account/provisioning-profiles/create-an-app-store-provisioning-profile/)

## 6. 組み立てて送る

1. Codemagic でこのアプリを開き、「Start new build」
2. ブランチは `main`、ワークフローは「TestFlightへ送る」。`ios-app` で直したものは、先に 0 の 3 のやり方で `main` に取り込む
3. 緑になると、App Store Connect の「TestFlight」に出てくる。出るまで少し待つ

自動では動かない。無料の分を使い切らないよう、送りたいときだけ押す。
赤くなったら、止まった段の文を読む（鍵は出ないが、見せる前に一度目を通す）。

## 7. TestFlight で、実機で試す

1. App Store Connect の「TestFlight」→「内部テスト」の「＋」でグループを作り、自分を入れる。ここまでは審査がない
2. iPhone に TestFlight アプリを入れ、届いた招待から開く
3. 次を全部試す
   - [ ] 会社と予定を足し、アプリを完全に閉じて開き直しても残っている
   - [ ] iPhoneを再起動しても残っている
   - [ ] 機内モードで全部の画面が開く
   - [ ] 通知を許可し、2時間以上先の面接を入れて、通知が来る。押すとその会社が開く
   - [ ] 通知を断っても、ほかは使える
   - [ ] 「記録と設定」からポリシーを開いたまま通知を押し、「アプリに戻る」を押すと、その会社が開く
   - [ ] 「iPhoneのカレンダーに入れる」で予定が入る
   - [ ] 書き出して「ファイル」に保存し、読み込むと元に戻る。共有を途中でやめると「書き出しました」と出ない
   - [ ] 明るい画面と暗い画面の両方で、起動するときに色がちらつかない
   - [ ] 上の時計や下の線と、ボタンや文字が重ならない
   - [ ] 長い文を書くとき、キーボードで欄と「保存」が隠れない
   - [ ] 設定で文字を大きくしても読める
   - [ ] iPadで開いても崩れない（借りられれば）

くわしく：[内部テスターの追加](https://developer.apple.com/jp/help/app-store-connect/test-a-beta-version/add-internal-testers/)

## 8. 審査に出す

入れる文は [store/app-store-connect.md](../store/app-store-connect.md) にある。

1. スクリーンショット、説明、サポートURLを入れる（[大きさの決まり](https://developer.apple.com/jp/help/app-store-connect/reference/app-information/screenshot-specifications/)）
2. 「アプリのプライバシー」は「いいえ、このアプリからデータを収集しません」を選び、**最後に「公開」を押す**（[手順](https://developer.apple.com/jp/help/app-store-connect/manage-app-information/manage-app-privacy/)）
3. 年齢制限の質問に答える
4. 「価格および配信状況」で無料にし、配信する国を**日本だけ**にする（[手順](https://developer.apple.com/jp/help/app-store-connect/manage-your-apps-availability/manage-availability-for-your-app-on-the-app-store/)）。同じ画面に、Apple silicon搭載MacとApple Vision Proで配るかを選ぶ所があれば、**両方とも外す**。このアプリはiPhoneでしか確かめていない
5. EUのトレーダーかどうかを聞かれたら、ページの説明を読んで自分で答える。EUで配らなくても聞かれる。トレーダーにすると、住所と電話番号も公開の対象になる（[説明](https://developer.apple.com/jp/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/)）
6. バージョンのページの「ビルド」で、TestFlightで試したものを選ぶ
7. リリースの方法は「手動でリリース」にすると、通った後に自分で公開の日を選べる
8. 「審査用に追加」→「審査へ提出」（[手順](https://developer.apple.com/jp/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/)）

落ちても、理由が App Store Connect に届く。直して、同じ所からまた出せる。お金は追加でかからない。

## 2回目から

- 直したら Codemagic で「Start new build」を押す。組み立て番号は勝手に増える
- 公開した後の更新では、版（1.0.0）も上げる。`ios/App/App.xcodeproj/project.pbxproj` の `MARKETING_VERSION` を2か所とも直す
- **2027年4月から**は iOS 27 以降のSDKで作ったものだけが受け付けられる。今の設定（Xcode 27.2）で足りている。同じ月から、この版で作ると iPhone Duo の画像も要る。シミュレータで撮れる（[決まり](https://developer.apple.com/news/upcoming-requirements/)）
- 年会費を払うのをやめると、新しくダウンロードできなくなる。払い直すと戻る（[更新の説明](https://developer.apple.com/jp/support/renewal/)）

## 設定の置き場所（直すとき用）

| したいこと | 場所 |
|---|---|
| iPhoneに見せる名前、許可の説明文、向き | `ios/App/App/Info.plist` |
| 起動画面の地の色 | `ios/App/App/Assets.xcassets/Paper.colorset`（`style.css` の `--paper` と同じ色にする） |
| アプリのアイコン | `ios/App/App/Assets.xcassets/AppIcon.appiconset`（1024px、透過なし、角は丸めない） |
| ファイルの日時などを読む理由の届け出 | `ios/App/App/PrivacyInfo.xcprivacy`（プラグインを足したら見直す） |
| 試し組みと画面の自動の確認 | `.github/workflows/ios.yml`、`ios/UITests/UITests.swift` |
| App Store へ送る組み立て | `codemagic.yaml` |
