// iPhone版の中身（www/）を、public/ と app-ios/ から毎回作り直す。
// 実行: node tools/build-ios.mjs            … 試しに組み立てる
//       node tools/build-ios.mjs --release  … App Storeに出す用。足りないものがあれば止まる
import { readFileSync, writeFileSync, rmSync, mkdirSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url)), www = join(root, 'www'), release = process.argv.includes('--release');
const stop = text => { console.error('組み立てを止めました：' + text); process.exit(1); };
const short = text => (release ? stop(text) : console.warn('注意：' + text + '（出す用の組み立てでは止まります）'));
const read = path => readFileSync(join(root, path), 'utf8').replaceAll('\r\n', '\n');

// Webだけで使うもの。アプリには入れない
const WEB_ONLY = ['sw.js', 'pwa.js', '404.html', 'og.png', 'manifest.json', '_headers'];
for (const name of WEB_ONLY) if (!existsSync(join(root, 'public', name))) stop(`public/${name} がありません。名前が変わったなら、tools/build-ios.mjs も直してください。`);
const core = 'node_modules/@capacitor/core/dist/capacitor.js';
if (!existsSync(join(root, core))) stop(`${core} がありません。先に npm ci を実行してください。`);

// index.html をアプリ用に直す。目当ての文がちょうど1つないときは、気付けるように止まる
let html = read('public/index.html');
function swap(from, to, count = 1) {
  const n = html.split(from).length - 1;
  if (n !== count) stop(`public/index.html の中に ${count}個あるはずの文が ${n}個でした： ${from}`);
  html = html.replaceAll(from, to);
}
function drop(pattern, count) { // 行ごと消す
  const found = html.match(pattern) || [];
  if (found.length !== count) stop(`public/index.html から消す行が ${count}行のはずが ${found.length}行でした： ${pattern}`);
  html = html.replace(pattern, '');
}
swap('<html lang="ja">', '<html lang="ja" class="ios">');
swap('content="width=device-width,initial-scale=1"', 'content="width=device-width,initial-scale=1,viewport-fit=cover"');
// アプリの中のページは capacitor://localhost から開く。'self' だけでも当てはまるが、外れると画面が真っ白になるので、はっきり書いておく
swap("default-src 'self'; style-src 'self'", "default-src 'self' capacitor://localhost; style-src 'self' capacitor://localhost");
swap("img-src 'self' data:; worker-src 'self'; manifest-src 'self';", "img-src 'self' capacitor://localhost data:;");
drop(/^<!-- LINEなどで.*\n/gm, 1);
drop(/^<meta (property="og:|name="twitter:).*\n/gm, 6);
drop(/^<link rel="manifest".*\n/gm, 1);
drop(/^<script defer src="pwa\.js"><\/script>\n/gm, 1);
swap('<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="ios.css">');
swap('<script defer src="contact.js"></script>\n<script defer src="companies.js"></script>\n<script defer src="store.js"></script>',
  ['capacitor.js', 'contact.js', 'companies.js', 'plan.js', 'native.js', 'store.js'].map(name => `<script defer src="${name}"></script>`).join('\n'));
swap('<a id="v-google" class="link" target="_blank" rel="noopener">Googleカレンダーに入れる</a>', '<button type="button" id="v-google" class="link">iPhoneのカレンダーに入れる</button>');

// 問い合わせ先とポリシー。審査で必ず見られる
const contact = /const CONTACT_URL = '([^']*)'/.exec(read('public/contact.js'));
if (!contact) stop('public/contact.js の CONTACT_URL が見つかりません。');
if (!/^https:\/\/\S+$/.test(contact[1])) short('問い合わせ先が空です。public/contact.js の CONTACT_URL に、フォームなどのURLを入れてください。');
for (const name of ['privacy.html', 'support.html']) if (!existsSync(join(root, 'public', name))) short(`public/${name} がありません。アプリの「記録と設定」から開くページです。`);

rmSync(www, { recursive: true, force: true });
mkdirSync(www);
cpSync(join(root, 'public'), www, { recursive: true, filter: path => !WEB_ONLY.some(name => path === join(root, 'public', name)) });
cpSync(join(root, 'app-ios'), www, { recursive: true }); // companies.js はここで、架空の見本だけのものに入れ替わる
writeFileSync(join(www, 'capacitor.js'), read(core).replace(/^\/\/# sourceMappingURL=.*\n?/m, ''));
writeFileSync(join(www, 'index.html'), html);

// できたものの確かめ。読み込む部品がそろっているか、Web版だけの文や実在の会社が混ざっていないか
for (const page of readdirSync(www).filter(name => name.endsWith('.html')))
  for (const [, file] of readFileSync(join(www, page), 'utf8').matchAll(/(?:src|href)="([^":#]+)(?:#[^"]*)?"/g))
    if (!existsSync(join(www, file))) stop(`www/${page} が読み込む ${file} がありません。`);
if (!/^const STARTER = \[\];/m.test(readFileSync(join(www, 'companies.js'), 'utf8'))) stop('www/companies.js に、会社が最初から入っています。');
console.log(`www/ を作りました（${readdirSync(www).length}個のファイル${release ? '、出す用' : ''}）`);
