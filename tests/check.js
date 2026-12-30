// 書き出し・読み込みとカレンダーの検査。実行: node tests/check.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const T = vm.runInThisContext(`(()=>{${read('companies.js')}${read('transfer.js')}${read('compare.js')};return {scoreOf,rankCompanies,suggestWeights,askedIn,partOf,STARTER,makeBackup,readBackup,makeCalendar,fold,isDate,googleCalendarUrl,mend,fixUrl}})()`);
const app = read('app.js');
const list = name => vm.runInNewContext(app.match(new RegExp(`const ${name} = (\\[[^\\]]*\\])`))[1]);
const REASONS = [...list('REASONS')], STAGES = [...list('STAGES')];
const restore = text => T.readBackup(text, STAGES, REASONS);

// 書き出して読み込むと、完全に元に戻る
const records = {
  's-sakura': { name: 'さくらインターネット', biz: 'クラウド', place: '大阪', url: 'https://www.sakura.ad.jp/', status: 'like', at: 5, stage: '面接中', due: '2027-03-01', next: '一次面接', reasons: ['事業内容', '勤務地'], why: '"引用" と <b> と\n改行' },
  'c-abc123': { name: '株式会社テスト', status: 'pass', at: 9, reasons: [], note: '絵文字😀' },
  'c-new1': { name: '新しい形', status: 'like', at: 3, reasons: [], mypage: 'https://example.com/', stage: '終了', rate: 4, hist: ['書類提出済み', '面接中', '終了'],
    events: [{ id: 'a1', date: '2027-03-05', time: '13:30', title: '一次面接', done: true }], notes: [{ id: 'n1', date: '2027-03-05', title: '一次', text: '長い\n記録' }] },
  'e-abc': { kind: 'es', q: '学生時代に力を入れたこと', a: '回答', limit: 400, company: 'c-new1', at: 8 },
  'w-axis': { kind: 'axis', weights: { 勤務地: 3, 働き方: 0 } },
  'c-new2': { name: '点を付けた会社', field: 'ゲーム', status: 'like', at: 4, reasons: [], scores: { 勤務地: 5, 働き方: 1 }, events: [{ id: 'u1', date: '', time: '', title: '日程調整中', done: false }] },
  's-sky': { name: 'Sky', status: 'gone', at: 7, reasons: [] },
  'c-kubun': { name: '区分のある会社', status: 'like', at: 6, reasons: [], course: 'インターン' },
  'e-sent': { kind: 'es', q: '志望動機', a: '出した文', limit: 0, company: '', at: 9, type: '志望動機', sent: '2027-03-01' },
  'c-end': { name: '終わった会社', status: 'like', at: 2, reasons: [], stage: '終了', end: '辞退した', notes: Array.from({ length: 60 }, (_, i) => ({ id: 'n' + i, date: '', title: '', text: 'あ'.repeat(5000) })) },
};
assert.deepEqual(restore(T.makeBackup(records)), records);

// 端末の中の記録：正しいものは何も変えず、形の壊れた所だけを空にして、残りは開ける
assert.deepEqual(T.mend(records), records);
assert.deepEqual(T.mend({ 'c-a': { name: 'a', events: 5, notes: 'x', reasons: {}, scores: 1, due: 9 }, 'c-b': { name: 'b', events: [null, { id: 'k1', date: 3, title: '面接', done: true }] }, 'c-c': null, 'e-a': {}, 'w-axis': { weights: [] } }),
  { 'c-a': { name: 'a', events: [], notes: [] }, 'c-b': { name: 'b', events: [{ id: 'k1', date: '', time: '', title: '面接', done: true }] }, 'e-a': { q: '', a: '', company: '' }, 'w-axis': {} });
assert.deepEqual(T.mend({ 'c-a': { status: 'like' }, 'c-b': { name: 5, note: [1], url: {} }, 's-sky': { name: 5, status: 'gone' } }), { 'c-a': { status: 'like', name: '名前のない会社' }, 'c-b': { name: '名前のない会社' }, 's-sky': { status: 'gone' } });
for (const bad of [null, [], 'x', 5]) assert.throws(() => T.mend(bad));
// 提出日が日付でなければ、提出していない文として開く。読むだけの画面に閉じ込めない
assert.equal(T.mend({ 'e-a': { q: 'q', a: 'a', sent: 5 } })['e-a'].sent, ''); assert(!('sent' in T.mend({ 'e-a': { q: 'q', a: 'a' } })['e-a']));

// URLの「https://」を補い、URLにならないものは断る
for (const [text, url] of [['', ''], [undefined, ''], ['job.example.com/2028', 'https://job.example.com/2028'], ['https://a.jp/', 'https://a.jp/'], ['http://a.jp', 'http://a.jp'],
  ['javascript:alert(1)', null], ['採用ページ', null], ['a b.jp', null], ['me@a.jp', null]]) assert.equal(T.fixUrl(text), url, text);

// 壊れたファイルや別のファイルは断る
for (const bad of ['', '{', 'null', '[]', '{"records":{}}', '{"kind":"jikulog-backup","version":1,"records":{}}', '{"kind":"jikulog-backup","version":3,"records":{"c-a":{"name":"x"}}}'])
  assert.throws(() => restore(bad), Error, bad);
// 知らない項目、変な型、長すぎる文字、ない日付は捨てる
const odd = restore(JSON.stringify({ kind: 'jikulog-backup', version: 1, records: {
  'c-a': { name: 'x'.repeat(200), status: 'hack', stage: 'なし', due: '2027-02-31', reasons: ['うそ', '安定性'], evil: 1, at: 'x' },
  'c-d': { name: 'd', status: 'like', at: 1, reasons: [], rate: 9, course: 'うそ', events: [{ id: '"x', date: '2027-01-01' }, { id: 'ok', date: 'x' }, null], notes: 'x', hist: ['うそ'] },
  'w-axis': { weights: { 勤務地: 9, うそ: 1, 働き方: '2', 安定性: 2 } }, 'e-x': { q: '', a: '' }, 'e-y': { q: 5, a: 'y', company: '"', limit: -1, type: 'うそ', sent: '2027-02-31' },
  '"><script>': { name: 'a' }, 'c-b': null, 'c-c': { name: 5 }, '__proto__x': { name: 'a' } } }));
assert.deepEqual(odd, { 'w-axis': { kind: 'axis', weights: { 安定性: 2 } }, 'c-d': { name: 'd', status: 'like', at: 1, reasons: [], events: [], notes: [], hist: [] }, 'e-y': { kind: 'es', q: '', a: 'y', company: '', limit: 0, at: 0 }, 'c-a': { name: 'x'.repeat(80), status: 'deck', at: 0, reasons: ['安定性'] } });

// 最初の版の「次にやること」は100字まで入った。書き出して読み込んでも切れない
assert.equal(restore(JSON.stringify({ kind: 'jikulog-backup', version: 2, records: { 'c-a': { name: 'a', events: [{ id: 'old', date: '', title: 'あ'.repeat(100) }] } } }))['c-a'].events[0].title.length, 100);

// カレンダー：1行75バイト以内、終日の予定、記号の置き換え
const ics = T.makeCalendar([{ id: 'c-a', name: 'とても長い名前の株式会社'.repeat(6), next: 'ES;提出,確認', due: '2027-12-31' }]);
for (const line of ics.split('\r\n')) assert(Buffer.byteLength(line) <= 75, '長すぎる行');
const joined = ics.replace(/\r\n /g, '');
assert(joined.includes('DTSTART;VALUE=DATE:20271231\r\n') && joined.includes('DTEND;VALUE=DATE:20280101\r\n'), '年をまたいでも次の日になる');
assert(joined.includes('ES\\;提出\\,確認') && !ics.includes('\uFFFD'));
assert(T.googleCalendarUrl({ name: 'A&B', next: '', due: '2027-02-28' }).endsWith('text=A%26B%EF%BC%9A%E7%B7%A0%E5%88%87%E3%83%BB%E4%BA%88%E5%AE%9A%E6%97%A5&dates=20270228/20270301'));

// 時刻のある予定。23時台は次の日にまたがる
const timed = T.makeCalendar([{ id: 'c-a-1', name: 'A', next: '面接', due: '2027-12-31', time: '23:30' }]);
assert(timed.includes('DTSTART:20271231T233000\r\n') && timed.includes('DTEND:20280101T003000\r\n'));
assert(T.googleCalendarUrl({ name: 'A', next: '面接', due: '2027-03-01', time: '09:00' }).endsWith('dates=20270301T090000/20270301T100000&ctz=Asia/Tokyo'));

// 会社くらべ：重み付きの点数、付けていない軸は数えない、必須が低い会社は後ろ、未採点は最後
{
  const axes = ['a', 'b', 'c'], w = { a: 2, b: 1, c: 0 };
  assert.deepEqual(T.scoreOf({ a: 5, b: 2, c: 1 }, w, axes), { point: 80, done: 2, all: 2, lack: [] });
  assert.equal(T.scoreOf({ a: 3 }, w, axes).point, 60); assert.equal(T.scoreOf({}, w, axes).point, null); assert.equal(T.scoreOf({ a: 5 }, { a: 0, b: 0, c: 0 }, axes).point, null);
  const order = T.rankCompanies([{ id: 1 }, { id: 2, scores: { a: 5, b: 2 } }, { id: 3, scores: { a: 3, b: 3 } }, { id: 4, scores: { a: 5, b: 5 } }], { b: 3 }, axes).map(x => x.c.id);
  assert.deepEqual(order, [4, 3, 2, 1]);
  assert.deepEqual(T.suggestWeights([{ name: 'a', like: 3, pass: 1 }, { name: 'b', like: 1, pass: 0 }, { name: 'c', like: 5, pass: 5 }], { c: 3 }), { a: 1, b: 1, c: 3 });
  assert.deepEqual(T.askedIn('【聞かれたこと】\n・志望動機\n・\n- 強み\n\n【答えたこと】\n・はい'), ['志望動機', '強み']); assert.deepEqual(T.askedIn('自由に書いた'), []);
  assert.deepEqual(T.partOf('【聞かれたこと】\n・a\n【次に直すこと】\n・結論から話す\n', '次に直すこと'), ['結論から話す']); assert.deepEqual(T.partOf(undefined, '次に直すこと'), []);
}

// 最初から入っている会社
assert.equal(new Set(T.STARTER.map(c => c.id)).size, T.STARTER.length);
for (const c of T.STARTER) assert(/^s-[a-z0-9]+$/.test(c.id) && c.url.startsWith('https://') && c.name && c.biz && c.place);
console.log('OK 書き出しと読み込み、壊れた記録の補い、カレンダー、会社くらべ、会社カード');
