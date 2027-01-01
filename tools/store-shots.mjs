// App Storeに載せる画像（1320×2868）を store/shots/ に作る。中身は架空の会社の見本で、実際のアプリを動かして撮る。
// 実行: node tools/store-shots.mjs <playwright-core のある node_modules の場所> [撮る元のフォルダ]
// 場所は環境変数 PLAYWRIGHT_DIR でも渡せる。撮る元を省くと www/（アプリに入るものと同じ画面。先に node tools/build-ios.mjs で作る）
import http from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RECORDS, NOW } from './store-sample.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = join(ROOT, 'store', 'shots');
const lib = process.argv[2] || process.env.PLAYWRIGHT_DIR;
if (!lib) { console.error('playwright-core のある node_modules の場所を付けてください。例: node tools/store-shots.mjs C:/tools/node_modules'); process.exit(1); }
const { chromium } = createRequire(join(resolve(lib), 'x.js'))('playwright-core');
const from = resolve(ROOT, process.argv[3] || 'www');
if (!existsSync(join(from, 'app.js'))) { console.error(`${from} に画面がありません。先に node tools/build-ios.mjs を実行してください。`); process.exit(1); }

// www はiPhoneの部品を呼ぶので、ふつうのブラウザでは記録を読めずに止まる。撮る間だけ、ファイルの読み書きと通知の返事をする
function fakePhone() {
  const files = {}, none = () => { throw Object.assign(new Error('ファイルがない'), { code: 'OS-PLUG-FILE-0008' }); };
  const answer = {
    readFile: ({ path }) => (path in files ? { data: btoa(Array.from(new TextEncoder().encode(files[path]), n => String.fromCharCode(n)).join('')) } : none()),
    writeFile: ({ path, data }) => { files[path] = data; return { uri: path }; },
    readdir: none, rmdir: none, checkPermissions: () => ({ display: 'denied' }), getPending: () => ({ notifications: [] }),
  };
  const methods = [...Object.keys(answer).map(name => ({ name, rtype: 'promise' })), { name: 'addListener' }];
  window.webkit = { messageHandlers: { bridge: {} } }; // これがあると、Capacitorは「iPhoneの中」とみなす
  window.Capacitor = { PluginHeaders: ['Filesystem', 'LocalNotifications', 'App'].map(name => ({ name, methods })), nativePromise: async (part, name, o) => answer[name](o), nativeCallback: () => '' };
}

// 画面。見出しは2行までで言い切る。go は、その画面を出すまでの操作
const SHOTS = [
  ['1-board', '締切と面接が、\n近い順に並ぶ', '#board'],
  ['2-brief', '面接の前に、\nこの1枚だけ読む', '#p-c_asanagi'],
  ['3-axis', '選んだ理由から、\n自分の軸が見つかる', '#axis'],
  ['4-compare', '自分の軸で、\n会社をくらべる', '#compare'],
  ['5-es', '字数も提出日も、\nESと一緒に残る', '#es'],
  ['6-plan', '今月の予定を、\n1枚で見渡す', '#plan', p => p.click('[data-day="2027-03-12"]')],
];

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((q, r) => {
  const file = join(from, new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html'));
  try { if (!file.startsWith(from + sep)) throw 0; const body = readFileSync(file); r.setHeader('content-type', TYPES[extname(file)] || 'application/octet-stream'); r.end(body); }
  catch { r.statusCode = 404; r.end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));

const browser = await chromium.launch({ channel: 'msedge' });
try {
  // iPhoneの画面から、時計の帯（62）を除いた大きさ。3倍で撮ると幅1206になり、縮めずにそのまま貼れる
  const W = 402, H = 812;
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'ja-JP', colorScheme: 'light', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  if (existsSync(join(from, 'native.js'))) await page.addInitScript(fakePhone);
  page.on('pageerror', e => { console.error('画面のエラー:', e.message); process.exitCode = 1; });
  await page.clock.setFixedTime(new Date(NOW)); // いつ撮っても同じ日付の画面になるように
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34 } }); // 下の横棒の分の余白
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html#data`);
  // アプリの「読み込む」をそのまま使う。記録の置き場所が変わっても、この道具は直さなくてよい
  await page.waitForSelector('[data-do="import"]');
  await page.setInputFiles('#file', { name: 'sample.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ kind: 'jikulog-backup', version: 2, records: RECORDS })) });
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('読み込みました'));
  // 予定を読み込むと、通知で知らせるかを聞く帯が出る。答えたあとの画面を撮る
  if (await page.evaluate(() => !!window.native)) await page.click('[data-do="nonotify"]');
  await page.waitForFunction(() => !document.getElementById('toast').textContent, null, { timeout: 15000 });

  mkdirSync(OUT, { recursive: true });
  const sheet = await context.newPage();
  await sheet.setViewportSize({ width: 440, height: 956 });
  for (const [name, title, hash, act] of SHOTS) {
    await page.evaluate(h => { location.hash = h; scrollTo(0, 0); }, hash);
    await page.waitForTimeout(400);
    if (act) { await act(page); await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); await page.waitForTimeout(300); }
    // 右下の「＋」に文字が隠れると読めない。検索結果にも出る画像なので、重なったら見本の件数や文の長さを直す
    const hit = await page.evaluate(() => {
      const b = document.getElementById('add').getBoundingClientRect(), out = [], walk = document.createTreeWalker(document.getElementById('main'), NodeFilter.SHOW_TEXT);
      while (b.width && walk.nextNode()) { const r = document.createRange(), cut = walk.currentNode.parentElement.getBoundingClientRect(); r.selectNodeContents(walk.currentNode); if (walk.currentNode.parentElement.checkVisibility() && [...r.getClientRects()].some(q => q.width > 1 && q.right > b.left && q.left < b.right && Math.min(q.bottom, cut.bottom + 2) > b.top && q.top < b.bottom) && !walk.currentNode.parentElement.closest('.sr')) out.push(walk.currentNode.data.trim()); }
      return out.filter(Boolean);
    });
    if (hit.length) { console.error(`${name}: 「＋」のボタンが文字に重なっています： ${hit.join(' / ')}`); process.exitCode = 1; }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) throw new Error(`${name}: 画面が横に${over}はみ出しています`);
    const shot = (await page.screenshot()).toString('base64');
    await sheet.setContent(`<!doctype html><html lang="ja"><meta name="viewport" content="width=device-width"><style>
      body{margin:0;height:956px;overflow:hidden;background:#1b3f7d;color:#fff;font:700 35px/1.36 "Hiragino Sans","Noto Sans JP",sans-serif}
      h1{display:grid;align-content:center;height:144px;margin:0;padding:4px 23px 0;font:inherit;white-space:pre-line}
      img{display:block;width:${W}px;height:${H}px;margin:0 auto;border-radius:20px 20px 0 0}</style><h1>${title}</h1><img src="data:image/png;base64,${shot}">`);
    await sheet.evaluate(() => Promise.all([document.fonts.ready, document.images[0].decode()]));
    // App Storeは透明を含む画像を受け取らない。JPEGなら透明が入ることはない
    await sheet.screenshot({ path: join(OUT, name + '.jpg'), type: 'jpeg', quality: 95 });
    console.log(name);
  }
} finally { await browser.close(); server.close(); }
