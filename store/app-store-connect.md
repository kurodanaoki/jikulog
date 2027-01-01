# App Store Connect に貼る文

ジクログ 1.0.0（iPhone）の登録で入れるものを、画面の順に並べた。枠の中をそのまま貼る。
字数は数えてある。文を直したら `node tools/store-count.mjs` で数え直す。
「本人が決める」と書いた欄は、まだ空いている。

決まりは2027年1月1日にAppleの公式ページで確かめた。
[入力欄の決まり](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/)、
[名前とサブタイトル](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/)、
[年齢区分](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/)、
[App Privacy](https://developer.apple.com/app-store/app-privacy-details/)

## 出す前に済ませること

- [ ] 問い合わせ先を決めて `public/contact.js` に入れる（空だと、サポートのページに「準備中」と出る。Appleは、実際に連絡できる先をサポートURLに求めている）
- [ ] `ios-app` を `main` に取り込んで公開した（手順は [docs/ios.md](../docs/ios.md) の0。下の2つのページは、`main` に入るまで開けない。問い合わせ先を変えたときも取り込み直す）
- [ ] `privacy.html` と `support.html` が、下のURLで開けることを、ログインしていないブラウザで確かめる。サポートに「準備中」と出ていないことも見る
- [ ] ポリシーの「作成」の日付を、公開した日に直す
- [ ] 下の文と画像が、できあがったアプリと同じかを実機で確かめる。違う所は文の方を直す

## 新規Appを作る画面

| 欄 | 入れるもの |
|---|---|
| プラットフォーム | iOS |
| プライマリ言語 | 日本語 |
| バンドルID | `io.github.kurodanaoki.jikulog` |
| SKU | `jikulog-ios`（自分だけが見る番号。後から変えられない） |

## App情報

### 名前（30字まで）
<!-- count: chars 30 -->
```
ジクログ - 就活の締切と選考を管理
```
ホーム画面のアイコンの下は「ジクログ」だけになる。

### サブタイトル（30字まで）
<!-- count: chars 30 -->
```
自分の軸が見つかる、会社くらべとES
```

### カテゴリ
メイン：**仕事効率化**　サブ：**ビジネス**
締切と記録を管理する道具なので仕事効率化。就活のアプリはビジネスにも多いので、そちらからも見つけられるようにする。

### コンテンツ配信権
「第三者のコンテンツを含む、表示する、またはアクセスする」→ **いいえ**
iPhone版には実在の会社の情報を入れていない。見本は架空の会社。

### 年齢区分
答えは、全部「いいえ」か「なし」。**4+** になる見込み。画面に出た区分が違ったら、どこかの答えが違っている。

| 質問（英語は公式の名前） | 答え | 理由 |
|---|---|---|
| ペアレンタルコントロール Parental Controls | いいえ | 保護者向けの機能はない |
| 年齢の確認 Age Assurance | いいえ | 年齢を聞かない |
| 制限のないWeb閲覧 Unrestricted Web Access | いいえ | アプリの中にブラウザがない。リンクはSafariなど外のブラウザで開く |
| ユーザー生成コンテンツ User-Generated Content | いいえ | 書いたものは本人の端末に残るだけで、ほかの人に配らない |
| ソーシャルメディア Social Media | いいえ | 投稿も、ほかの人の投稿を見る所もない |
| 13歳未満のソーシャルメディア無効化 | いいえ（出れば） | ソーシャルメディアがない |
| メッセージとチャット Messaging and Chat | いいえ | 人と話す機能がない |
| **位置の共有 Shared Location**（2026年11月から） | いいえ | 位置情報を使わない。「勤務地」は手で入れる文字 |
| 広告 Advertising | いいえ | 広告を出さない |
| 下品な言葉・冗談 Profanity or Crude Humor | なし | 内容にない |
| 恐怖 Horror/Fear Themes | なし | 内容にない |
| 酒・たばこ・薬物 Alcohol, Tobacco, or Drug Use | なし | 内容にない |
| **恋愛・出会い Dating and Relationships**（2026年11月から） | いいえ | 人と出会う機能も、恋愛の相手をするキャラクターもない |
| 医療・治療の情報 Medical or Treatment Information | なし | 内容にない |
| 健康 Health or Wellness Topics | いいえ | 内容にない |
| 大人向け・性的な内容（3問） | なし | 内容にない |
| 暴力・武器（4問） | なし | 内容にない |
| 賭け事 Gambling／疑似ギャンブル Simulated Gambling | いいえ／なし | 内容にない |
| 競争 Contests | なし | 利用者どうしを競わせない。「会社くらべ」は、本人が会社に付けた点の並べ替え |
| ルートボックス Loot Boxes | いいえ | 課金も抽選もない |

「子ども向け」と「より高い年齢区分に変更」は、どちらも選ばない（該当なし）。

### そのほかの質問が出たとき
- 規制対象の医療機器か → いいえ
- デジタル商品とサービス → 売っていない
- EUのデジタルサービス法（トレーダーかどうか） → 本人が決める。無料、広告なし、趣味で作ったものなら「トレーダーではない」に当たりやすいが、最後は本人の申告になる。日本だけで配信するときも、答えは求められる

## App Privacy

プライバシーポリシーURL
```
https://kurodanaoki.github.io/jikulog/privacy.html
```

「このAppからデータを収集しますか」→ **いいえ、収集しません**

Appleの言う「収集」は、端末の外へ送り、開発者や提携先が、その場の処理に要る時間より長く見られる状態にすること。ジクログは記録を端末の中だけで扱い、解析や広告の部品も入れていない。ファイルの共有とカレンダーへの追加は、本人が送り先を選ぶ操作で、開発者には届かない。問い合わせは、外のブラウザで開く。

次のどれかを足したら、答えを見直す：アクセス解析、広告、落ちたときの記録を送る部品、ログイン、自分のサーバー、アプリの中の問い合わせフォーム。

## バージョン 1.0.0 の画面

### プロモーション用テキスト（170字まで。審査なしで変えられる）
<!-- count: chars 170 -->
```
締切と面接は、近い順に。会社を選んだ理由をためると、自分が何で選び、何で見送っているかが1文になります。面接の前に読む1枚も、書いた記録からできあがります。登録なし、広告なし。まずは見本で試せます。
```

### 説明（4000字まで）
<!-- count: chars 4000 -->
```
就活の締切と、会社ごとの記録をまとめるアプリです。登録はいりません。書いたことは、あなたのiPhoneに保存します。

気になった理由と見送った理由をためていくと、自分が会社を何で選んでいるかが見えてきます。その軸で会社をくらべ、面接の前に1枚で読み返せます。


■ 自分の軸が見つかる

会社を「気になる」「見送り」に分けて、理由を選びます。事業内容、勤務地、働き方など8つの中から押すだけです。ひとことも残せます。

たまってくると、「『事業内容』で選び、『働き方』で見送っている」のように、自分の選び方が1文になります。理由はまとめてコピーできるので、志望動機の下書きに使えます。


■ 会社くらべ

何を大事にするかを「見ない・ふつう・重視・必須」で決め、会社に1〜5点を付けると、点数の順に並びます。「必須」にした軸の点が低い会社は、合計が高くても分けて出します。


■ 面接の前に見る1枚

選んだ理由、出したES、前に聞かれたこと、次に直すこと。別々に書いた記録を、会社ごとに1枚に並べます。会場に向かう電車の中でも、上から読むだけです。


■ 締切と面接

・近い順に並び、あと何日かがすぐ分かります
・月のカレンダーで、予定の重なりに気付けます
・締切は前の日の20時と当日の8時、時刻の決まった面接は前の日の20時と2時間前に通知します
・朝9時より前の締切は、8時の代わりに2時間前に通知します
・通知に会社名を出さない設定があります
・iPhoneのカレンダーにも入れられます


■ ES

・字数を数えながら書けます。上限を超えると知らせます
・提出した文には日付の印が付き、そのまま残ります。直して使うときは複製します
・面接で聞かれた質問を、記録から集めて並べます


■ 記録の扱い

・会員登録も広告もありません
・書いたことを、開発者や企業に送りません
・電波がなくても使えます
・ファイルに書き出して、次の端末で読み込めます
・iPhoneのバックアップを使っていれば、ジクログの記録も一緒に入ります


■ できないこと

・求人の検索や、企業への応募はできません。会社は自分で入れます
・ほかの端末との自動の同期はありません
・マイページのパスワードを保管する機能はありません


はじめに「見本で試す」を押すと、架空の会社で一通り触れます。見本は、あとでまとめて消せます。
```

### キーワード（100バイトまで。日本語は1字3バイト）
<!-- count: bytes 100 -->
```
エントリーシート,インターン,志望動機,自己分析,面接対策,ガクチカ
```
- 区切りは半角のコンマだけで、空白は入れない。
- 入力欄の公式ページは「100バイトまで、1語は2字より長く」、別の公式ページは「100文字まで」と書いていて、食い違っている。上は、どちらの決まりでも通る長さにした。
- 名前に入っている「就活」「締切」「選考」「管理」は入れない（重ねても増えない）。ほかのアプリ名、会社名、サービス名は禁止。

入力欄が100文字まで受け付けたときは、こちらを使う。
<!-- count: chars 100 -->
```
エントリーシート,インターン,志望動機,自己分析,面接対策,ガクチカ,企業研究,就職活動,説明会,自己PR,Webテスト,スケジュール,カレンダー,締め切り,新卒採用,会社比較
```

### このバージョンの最新情報
最初の版では要らない（欄が出ない）。次の版からは必須。書き方の例：
<!-- count: chars 4000 -->
```
・（直したこと、足したことを、使う人の言葉で1行ずつ）
```

### サポートURL
```
https://kurodanaoki.github.io/jikulog/support.html
```

### マーケティングURL（任意）
空欄にする。Web版のアドレスは入れない。アプリの紹介ではなくWeb版そのものが開くので、「Webサイトを包んだだけのアプリ」と見られやすい。実在の会社の紹介も入っていて、上の「コンテンツ配信権」の答えと食い違って見える。紹介だけのページを作ったら、それを入れる。

### 著作権
**本人が決める。** 「2027 権利を持つ人の名前」の形で入れる。「©」はAppleが付けるので書かない。公開される。

### スクリーンショット（iPhone 6.9インチ、1320×2868）
`store/shots/` の6枚を、番号の順に入れる。ほかの大きさはAppleが縮めて使う。検索結果に出るのは最初の3枚まで。

| ファイル | 見出し |
|---|---|
| `1-board.jpg` | 締切と面接が、近い順に並ぶ |
| `2-brief.jpg` | 面接の前に、この1枚だけ読む |
| `3-axis.jpg` | 選んだ理由から、自分の軸が見つかる |
| `4-compare.jpg` | 自分の軸で、会社をくらべる |
| `5-es.jpg` | 字数も提出日も、ESと一緒に残る |
| `6-plan.jpg` | 今月の予定を、1枚で見渡す |

作り直すときは、先に `node tools/build-ios.mjs` で `www/` を新しくしてから `node tools/store-shots.mjs <playwright-core のある node_modules の場所>`。`www/`（アプリに入るものと同じ画面）から撮る。画面を直したら撮り直す。中の会社は全部架空（`tools/store-sample.mjs`）。

## App Reviewに関する情報

- サインインが必要ですか → **いいえ**
- 連絡先（名前、電話番号、メール） → **本人が決める。** 公開されない。電話番号は +81 から始める
- メモ（4000バイトまで。英語と日本語を続けて貼る）

<!-- count: bytes 4000 -->
```
[English]
Jikulog helps Japanese students manage job hunting: deadlines, interviews, application essays and the reasons they chose each company. The UI is in Japanese. No sign-in, no purchases, no ads.

Quick tour with sample data
1. On first launch, tap "見本で試す" (Try with samples). Fictional companies, events, essays and interview notes are added.
2. Tab 1 "選考": companies by nearest date. Tap "面接の前に見る" to open the one-page brief for the next interview.
3. Tab 5 "軸": the user's own selection criteria, summarized from the reasons. Tap "会社くらべ" to rank companies by weighted scores.
4. Tab 3 "ES": essays with character count and submitted mark.
5. Samples can be removed together from settings (top-right icon).

Testing notifications in a few minutes
Tap "+会社", type any name, choose "面接", set today's date and a time 2 hours and 3 minutes from now, then save. Choose "知らせる" and allow notifications. A local notification arrives in about 3 minutes, and tapping it opens that company.

Native features: local notifications, the iOS calendar editor, the share sheet, and on-device file storage.

The app is not a website wrapper. All screens are bundled, and it works in airplane mode. It makes no network requests; links open in the browser only when the user taps them. No data is collected.

What is different: it does not only track deadlines. It turns the user's reasons into their own criteria, compares companies with them, and builds a brief before each interview.

[日本語]
就活の締切、面接、ESと、会社を選んだ理由をまとめるアプリです。ログイン、課金、広告はありません。
見本：最初の画面の「見本で試す」を押すと、架空の会社と予定、ES、面接の記録が入ります。右上の設定でまとめて消せます。
通知の確かめ方：「＋会社」で会社名を入れ、「面接」を選び、今日の日付と、いまから2時間3分後の時刻で保存します。「知らせる」を選んで許可すると、約3分後に通知が出ます。押すと、その会社が開きます。
画面はすべてアプリの中にあり、機内モードでも動きます。外への通信はせず、情報を集めません。リンクは、押したときだけブラウザで開きます。
ほかとの違い：選んだ理由から自分の軸をまとめ、その軸で会社をくらべ、面接の前に読む1枚を作ります。
```

## 価格と配信

- 価格：無料
- 配信する国：**日本だけ**。画面も問い合わせも日本語なので。後から増やせる
- Apple silicon搭載MacとApple Vision Proでの配信：外す（確かめていないため）
- 輸出コンプライアンス：独自の暗号は使っていない →「上記のアルゴリズムのどれでもない」
- リリースの方法：「手動でリリース」。審査に通った後、公開ページと問い合わせ先を見直してから自分で出せる
- アクセシビリティの表示：いまは任意。実機で確かめるまで入れない
