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

// ===== iPhone版の計算（app-ios/plan.js） =====
{
  const ios = f => fs.readFileSync(path.join(__dirname, '..', 'app-ios', f), 'utf8');
  const P = vm.runInThisContext(`(()=>{${ios('companies.js')}${ios('plan.js')};return {STARTER,samples,packFile,unpackFile,noticePlan,calendarEvent,NOTICE_MAX}})()`);
  // ファイルの検算：途中で切れたもの、1文字違うもの、番号だけ違うものを見分ける
  const text = JSON.stringify({ a: '改行\n絵文字😀\ud800' }), file = P.packFile(12, text);
  assert.deepEqual(P.unpackFile(file), { n: 12, text });
  for (let i = 0; i < file.length; i++) assert.equal(P.unpackFile(file.slice(0, i)), null, `${i}文字で切れたファイル`);
  assert.equal(P.unpackFile(file.replace('改', '回')), null); assert.equal(P.unpackFile(file.replace('12', '13')), null); assert.equal(P.unpackFile(file + 'x'), null);

  // 知らせる時刻。時刻は端末の時差で数えるので、どこで動かしても同じ結果になる
  const ev = (date, time, title, o) => ({ c: 'c-a', e: date + time + title, name: 'A社', title, date, time, due: /締切/.test(title), meet: /面接/.test(title), ...o });
  const now = new Date(2027, 2, 4, 9, 0), pad = n => String(n).padStart(2, '0'), when = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const plan = (list, noName, at = now) => P.noticePlan(list, noName, at).map(x => `${when(x.schedule.at)} ${x.title}／${x.body}`);
  assert.deepEqual(plan([ev('2027-03-05', '', 'ES締切')]), ['2027-03-04 20:00 A社：ES締切／明日 3月5日（金）', '2027-03-05 08:00 A社：ES締切／今日 3月5日（金）']);
  assert.deepEqual(plan([ev('2027-03-05', '23:59', 'ES締切')]), ['2027-03-04 20:00 A社：ES締切／明日 3月5日（金）23:59まで', '2027-03-05 08:00 A社：ES締切／今日 3月5日（金）23:59まで']);
  assert.deepEqual(plan([ev('2027-03-05', '13:30', '面接')]), ['2027-03-04 20:00 A社：面接／明日 3月5日（金）13:30から', '2027-03-05 11:30 A社：面接／今日 3月5日（金）13:30から']);
  assert.equal(plan([ev('2027-03-05', '07:00', 'ES締切')])[1].slice(0, 16), '2027-03-05 05:00'); // 8時では間に合わない締切
  assert.deepEqual(plan([ev('2027-03-06', '01:00', '面接')]), ['2027-03-05 20:00 A社：面接／明日 3月6日（土）01:00から', '2027-03-05 23:00 A社：面接／明日 3月6日（土）01:00から']); // 2時間前が前の日になる
  assert.deepEqual(plan([ev('2028-01-01', '', 'ES締切')]).map(x => x.slice(0, 16)), ['2027-12-31 20:00', '2028-01-01 08:00']); // 年をまたぐ
  assert.deepEqual(plan([ev('2027-03-04', '', 'ES締切')]), []); assert.deepEqual(plan([ev('2027-03-04', '13:30', '面接')]).map(x => x.slice(0, 16)), ['2027-03-04 11:30']); // 過ぎた時刻は入れない
  assert.deepEqual(plan([ev('2027-03-05', '', 'ES締切')], false, new Date(2027, 2, 4, 20, 0)).length, 1); // ちょうどの時刻は、すぐ鳴ってしまうので入れない
  for (const t of plan([ev('2027-03-05', '', 'A社のES締切'), ev('2027-03-05', '10:00', 'A社 面接'), ev('2027-03-05', '', 'A社に電話')], true)) assert(!t.includes('A社') && /(締切|面接や説明会|予定)があります/.test(t), t);
  // 近い順に60件。番号は重ならず、32ビットに収まり、作り直しても同じ
  const many = P.noticePlan(Array.from({ length: 200 }, (_, i) => ev(`2027-${pad(4 + i % 9)}-${pad(1 + i % 28)}`, '', 'ES締切' + i)).reverse(), false, now);
  assert.equal(many.length, P.NOTICE_MAX); assert(many.every((x, i) => !i || many[i - 1].schedule.at <= x.schedule.at)); assert.equal(new Set(many.map(x => x.id)).size, 60);
  for (const x of many) assert(Number.isInteger(x.id) && x.id > 0 && x.id <= 0x7fffffff && x.schedule.at instanceof Date && x.sound);
  const twin = [ev('2027-03-09', '', 'ES締切'), ev('2027-03-09', '', 'ES締切')]; assert.equal(new Set(P.noticePlan(twin, false, now).map(x => x.id)).size, 4);
  assert.equal(P.noticePlan([ev('2027-03-09', '', 'x', { e: 'k' })], false, now)[0].id, P.noticePlan([ev('2027-04-01', '10:00', 'y', { e: 'k' })], true, now)[0].id);

  // カレンダー：終日は同じ日で終わり、時刻ありは1時間。月末の23時台も次の日へ進む
  const day = P.calendarEvent({ due: '2027-12-31', time: '' }, 'x'), hour = P.calendarEvent({ due: '2027-12-31', time: '23:30' }, 'x');
  assert(day.isAllDay && day.startDate === new Date(2027, 11, 31).getTime() && day.endDate === day.startDate); assert(!hour.isAllDay && when(new Date(hour.endDate)) === '2028-01-01 00:30');

  // 見本：実在の8社は入れず、書き出して読み込んでも変わらない形で、idは見本の印で始まる
  assert.deepEqual(P.STARTER, []);
  const sample = P.samples('2027-02-27');
  assert.deepEqual(restore(T.makeBackup(sample)), sample); assert.deepEqual(T.mend(sample), sample);
  for (const [id, r] of Object.entries(sample)) { assert(/^[ce]-mihon\d+$/.test(id)); if (r.name) assert(r.name.startsWith('みほん') && !T.STARTER.some(c => c.name === r.name)); if (r.company) assert(r.company in sample); }
  assert.equal(sample['c-mihon1'].events[0].date, '2027-02-28'); assert.equal(sample['c-mihon2'].events[0].date, '2027-03-02');
}
// ===== iPhone版の記録の置き場所（app-ios/native.js） =====
// ファイルをバイトで持つ代わりの端末。容量が足りないときは、切れたファイルを残して失敗する（本物と同じ）。
// 文字の途中で切れたファイルを utf8 と指定して読むと失敗する所も、本物に合わせてある
async function checkFiles() {
  const code = ['plan.js', 'companies.js', 'native.js'].map(f => fs.readFileSync(path.join(__dirname, '..', 'app-ios', f), 'utf8')).join('\n');
  const fail = (code, message = code) => { throw Object.assign(new Error(message), { code }); }, strict = new TextDecoder('utf-8', { fatal: true });
  const phone = files => {
    const box = { files, room: Infinity, unreadable: '', stuck: false };
    const Filesystem = {
      async writeFile({ path, data }) { const all = Buffer.from(data); files[path] = all.subarray(0, box.room); if (all.length > box.room) fail('OS-PLUG-FILE-0013'); return { uri: path }; },
      async readFile({ path, encoding }) {
        if (!(path in files)) fail('OS-PLUG-FILE-0008');
        if (box.unreadable && path.includes(box.unreadable)) fail('OS-PLUG-FILE-0013');
        if (!encoding) return { data: files[path].toString('base64') };
        try { return { data: strict.decode(files[path]) }; } catch { return fail('OS-PLUG-FILE-0013'); }
      },
      async rename({ from, to }) { if (box.stuck) fail('OS-PLUG-FILE-0013'); files[to] = files[from]; delete files[from]; },
      async deleteFile({ path }) { delete files[path]; },
      async readdir({ path }) { const all = Object.keys(files).filter(k => k.startsWith(path + '/')); return all.length ? { files: all.map(k => ({ name: k.slice(path.length + 1) })) } : fail('OS-PLUG-FILE-0008'); },
    };
    const el = { style: { setProperty() {} }, classList: { toggle() {} }, append() {}, remove() {} }, window = {};
    vm.runInNewContext(code, { window, document: { body: el, createElement: () => el }, Capacitor: { registerPlugin: name => ({ Filesystem }[name] || {}) }, TextDecoder, Uint8Array, atob, setTimeout: work => setImmediate(work) });
    return Object.assign(box, { disk: window.native.disk });
  };
  const KEY = 'jikulog-v1', A = 'jikulog/kiroku-a.txt', B = 'jikulog/kiroku-b.txt', put = async (d, key, value) => { d.setItem(key, value); await d.flush(key); };
  const broken = d => d.keys().filter(k => k.startsWith('jikulog-broken-')).map(k => d.getItem(k)).join('\n');
  const open = async files => { const p = phone(files); await p.disk.load(); return p; };

  // 2回書いたあと、新しい方をどのバイトで切っても、1つ前の記録で開き、知らせる。次に開いたときは、もう知らせない
  const base = {}, first = await open(base); await put(first.disk, KEY, '前の「さくら」'); await put(first.disk, KEY, '新しい「さくら」😀');
  assert.deepEqual(Object.keys(base).sort(), [A, B]);
  for (let cut = 0; cut < base[B].length; cut++) {
    const files = { ...base, [B]: base[B].subarray(0, cut) }, p = await open(files);
    assert.equal(p.disk.getItem(KEY), '前の「さくら」', `${cut}バイト`); assert(p.disk.lost, `${cut}バイトで切れても知らせる`); await p.disk.flush(KEY);
    const next = await open(files); assert.equal(next.disk.getItem(KEY), '前の「さくら」'); assert(!next.disk.lost);
  }
  // 両方をどこで切っても開ける。中身は、空き容量がなくてもよけてあり、そのあと何度保存しても残る
  for (let cut = 30; cut < base[A].length; cut++) {
    const files = { [A]: base[A].subarray(0, cut), [B]: base[B].subarray(0, cut) }, kept = files[A].toString(), p = phone(files);
    p.room = 0; await p.disk.load(); assert.equal(p.disk.getItem(KEY), null); assert(broken(p.disk).includes(kept), `${cut}バイト`);
    await assert.rejects(put(p.disk, KEY, 'x')); p.room = Infinity; for (const n of [1, 2, 3]) await put(p.disk, KEY, '次の記録' + n);
    const next = await open(files); assert.equal(next.disk.getItem(KEY), '次の記録3'); assert(broken(next.disk).includes(kept));
    for (const k of next.disk.keys().filter(k => k.startsWith('jikulog-broken-'))) next.disk.removeItem(k);
    assert.equal(broken((await open(files)).disk), '');
  }
  // 最初の書き込みが途中で切れても、次に開ける
  for (let room = 0; room < 60; room++) { const files = {}, p = await open(files); p.room = room; await assert.rejects(put(p.disk, KEY, '株式会社さくらの記録')); const next = await open(files); await put(next.disk, KEY, 'x'); assert.equal((await open(files)).disk.getItem(KEY), 'x'); }
  // 書きかけと印だけが、切れていても、本当に読めなくても、記録は開く。そのあと書いた印は、次も残る
  const marks = { ...base }, used = await open(marks);
  for (const n of [1, 2, 3, 4]) await put(used.disk, 'jikulog-notify', '前の印' + n);
  for (const unreadable of ['', 'kakikake']) {
    const files = unreadable ? { ...marks } : { ...base, 'jikulog/kakikake-a.txt': Buffer.from([0x6a, 0xe3, 0x81]), 'jikulog/kakikake-b.txt': Buffer.from([0x6a, 0xe3]) }, p = phone(files);
    p.unreadable = unreadable; await p.disk.load(); assert.equal(p.disk.getItem(KEY), '新しい「さくら」😀'); assert(p.disk.lost && p.disk.reset);
    await put(p.disk, 'jikulog-notify', 1); assert.equal((await open(files)).disk.getItem('jikulog-notify'), '1');
  }
  // 記録が本当に読めないときと、壊れた中身をよけられないときは、何も書かずに止まる
  for (const [files, o] of [[{ ...base }, { unreadable: 'kiroku' }], [{ [A]: base[A].subarray(0, 50) }, { stuck: true }]]) { const before = { ...files }, p = Object.assign(phone(files), o); await assert.rejects(p.disk.load()); assert.deepEqual(files, before); }
}
process.exitCode = 1; // 返事を待ったまま終わったときも、失敗にする
checkFiles().then(() => { process.exitCode = 0; console.log('OK 書き出しと読み込み、壊れた記録の補い、カレンダー、会社くらべ、会社カード、iPhone版の知らせと見本と記録の置き場所'); });
