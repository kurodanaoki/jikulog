// 書き出し・読み込みとカレンダーの検査。実行: node tests/check.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const T = vm.runInThisContext(`(()=>{${read('companies.js')}${read('transfer.js')};return {STARTER,makeBackup,readBackup,makeCalendar,fold,isDate,googleCalendarUrl}})()`);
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
  's-sky': { name: 'Sky', status: 'gone', at: 7, reasons: [] },
};
assert.deepEqual(restore(T.makeBackup(records)), records);

// 壊れたファイルや別のファイルは断る
for (const bad of ['', '{', 'null', '[]', '{"records":{}}', '{"kind":"jikulog-backup","version":1,"records":{}}', '{"kind":"jikulog-backup","version":3,"records":{"c-a":{"name":"x"}}}'])
  assert.throws(() => restore(bad), Error, bad);
// 知らない項目、変な型、長すぎる文字、ない日付は捨てる
const odd = restore(JSON.stringify({ kind: 'jikulog-backup', version: 1, records: {
  'c-a': { name: 'x'.repeat(200), status: 'hack', stage: 'なし', due: '2027-02-31', reasons: ['うそ', '安定性'], evil: 1, at: 'x' },
  'c-d': { name: 'd', status: 'like', at: 1, reasons: [], rate: 9, events: [{ id: '"x', date: '2027-01-01' }, { id: 'ok', date: 'x' }, null], notes: 'x', hist: ['うそ'] },
  'e-x': { q: '', a: '' }, 'e-y': { q: 5, a: 'y', company: '"', limit: -1 },
  '"><script>': { name: 'a' }, 'c-b': null, 'c-c': { name: 5 }, '__proto__x': { name: 'a' } } }));
assert.deepEqual(odd, { 'c-d': { name: 'd', status: 'like', at: 1, reasons: [], events: [], notes: [], hist: [] }, 'e-y': { kind: 'es', q: '', a: 'y', company: '', limit: 0, at: 0 }, 'c-a': { name: 'x'.repeat(80), status: 'deck', at: 0, reasons: ['安定性'] } });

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

// 最初から入っている会社
assert.equal(new Set(T.STARTER.map(c => c.id)).size, T.STARTER.length);
for (const c of T.STARTER) assert(/^s-[a-z0-9]+$/.test(c.id) && c.url.startsWith('https://') && c.name && c.biz && c.place);
console.log('OK 書き出しと読み込み、カレンダー、会社カード');
