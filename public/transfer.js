// 記録をファイルに書き出す・読み込む係と、締切をカレンダー用に変える係。
// 画面には触らず、受け取った値を変換して返すだけにしてある（tests/check.js で確かめやすい）。

const BACKUP_KIND = 'jikulog-backup';
const ENDS = ['落ちた', '辞退した', 'その他']; // 選考の終わり方
const COURSES = ['インターン', '本選考'];         // 選考の区分。付けていない記録もある
const TYPES = ['ガクチカ', '自己PR', '志望動機', 'その他']; // ESの設問の型。付けていなければ、設問の文から推す

// 端末の中の記録は、一部だけ形が壊れていることがある。1件のせいで全部が開けなくならないように、使えない所だけを空にする
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
function mend(all) {
  if (!isObject(all)) throw new Error('記録の形ではない');
  const word = v => (typeof v === 'string' ? v : ''), day = v => (isDate(v) ? v : '');
  const rows = (list, fix) => (Array.isArray(list) ? list.filter(isObject).map((x, i) => ({ ...x, id: word(x.id) || 'x' + i, title: word(x.title), date: day(x.date), ...fix(x) })) : []);
  const out = {};
  for (const [id, r] of Object.entries(all)) {
    if (!isObject(r)) continue;
    const rec = out[id] = { ...r };
    if (id.startsWith('e-')) Object.assign(rec, { q: word(r.q), a: word(r.a), company: word(r.company), ...('sent' in r && { sent: day(r.sent) }) });
    if (/^[sc]-/.test(id)) for (const f of ['name', 'field', 'biz', 'place', 'url', 'mypage', 'note', 'why', 'stage']) if (f in r && typeof r[f] !== 'string') delete rec[f];
    if (id.startsWith('c-')) rec.name ||= '名前のない会社';
    if ('events' in r) rec.events = rows(r.events, x => ({ time: isTime(x.time) ? x.time : '' }));
    if ('notes' in r) rec.notes = rows(r.notes, x => ({ text: word(x.text) }));
    for (const f of ['reasons', 'hist']) if (f in r && !Array.isArray(r[f])) delete rec[f];
    for (const f of ['scores', 'weights']) if (f in r && !isObject(r[f])) delete rec[f];
    if ('due' in r && !isDate(r.due)) delete rec.due;
  }
  return out;
}

// 「https://」を書かずに入れたURLを補う。URLにできないものは null
function fixUrl(text) {
  if (!text) return '';
  const url = /^https?:\/\//i.test(text) ? text : 'https://' + text;
  try { const { hostname, username } = new URL(url); return /[^.]\.[^.]/.test(hostname) && !username && !/\s/.test(url) ? url : null; } catch { return null; }
}

function makeBackup(records, now = new Date()) {
  return JSON.stringify({ kind: BACKUP_KIND, version: 2, savedAt: now.toISOString(), records }, null, 1);
}

// 読み込むファイルは壊れていたり、書き換えられていたりするかもしれない。
// 知っている項目だけを、決めた型と長さで取り出し、ほかは捨てる
function readBackup(text, stages, reasons) {
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('ジクログの記録ファイルではないようです。'); }
  if (!data || data.kind !== BACKUP_KIND || !data.records || typeof data.records !== 'object') throw new Error('ジクログの記録ファイルではないようです。');
  if (![1, 2].includes(data.version)) throw new Error(`新しい版のジクログで作られたファイルです。${globalThis.native ? 'アプリを新しくしてから' : 'ページを開き直してから'}試してください。`);
  const LENGTH = { name: 80, field: 40, biz: 300, place: 60, url: 400, mypage: 400, next: 100, note: 1000, why: 300 };
  const text_ = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const items = (list, max, read) => (Array.isArray(list) ? list.slice(0, max).filter(x => x && typeof x === 'object' && /^[a-z0-9]{1,40}$/.test(x.id)).map(read).filter(Boolean) : []);
  // 軸の名前と整数の組。決めた範囲の外は捨てる
  const numbers = (o, min, max) => Object.fromEntries(reasons.filter(a => Number.isInteger(o[a]) && o[a] >= min && o[a] <= max).map(a => [a, o[a]]));
  const all = {};
  for (const [id, r] of Object.entries(data.records)) {
    if (/^e-[a-z0-9]{1,40}$/.test(id) && r && typeof r === 'object') { // エントリーシート
      const es = { kind: 'es', q: text_(r.q, 300), a: text_(r.a, 5000), company: /^[sc]-[a-z0-9]{1,40}$/.test(r.company) ? r.company : '',
        limit: Number.isInteger(r.limit) && r.limit > 0 && r.limit <= 5000 ? r.limit : 0, at: Number.isFinite(r.at) ? r.at : 0,
        ...(TYPES.includes(r.type) && { type: r.type }), ...(isDate(r.sent) && { sent: r.sent }) };
      if (es.q || es.a) all[id] = es;
      continue;
    }
    if (id === 'w-axis' && r && r.weights && typeof r.weights === 'object') { // 会社くらべの重み
      all[id] = { kind: 'axis', weights: numbers(r.weights, 0, 3) };
      continue;
    }
    if (!/^[sc]-[a-z0-9]{1,40}$/.test(id) || !r || typeof r !== 'object') continue;
    const rec = {};
    for (const f in LENGTH) if (typeof r[f] === 'string') rec[f] = r[f].slice(0, LENGTH[f]);
    if (!rec.name) continue;
    rec.status = ['deck', 'like', 'pass', 'gone'].includes(r.status) ? r.status : 'deck';
    if (stages.includes(r.stage)) rec.stage = r.stage;
    if (isDate(r.due)) rec.due = r.due;
    for (const f of ['at', 'later']) if (Number.isFinite(r[f])) rec[f] = r[f];
    rec.at = rec.at || 0;
    rec.reasons = Array.isArray(r.reasons) ? reasons.filter(x => r.reasons.includes(x)) : [];
    if (Number.isInteger(r.rate) && r.rate >= 1 && r.rate <= 5) rec.rate = r.rate;
    if (r.scores && typeof r.scores === 'object') rec.scores = numbers(r.scores, 1, 5);
    if (COURSES.includes(r.course)) rec.course = r.course;
    if (rec.stage === '終了' && ENDS.includes(r.end)) rec.end = r.end;
    if (r.events) rec.events = items(r.events, 500, e => (e.date === '' || isDate(e.date)) && { id: e.id, date: e.date, time: isTime(e.time) ? e.time : '', title: text_(e.title, 100), done: e.done === true });
    if (r.notes) rec.notes = items(r.notes, 500, n => ({ id: n.id, date: isDate(n.date) ? n.date : '', title: text_(n.title, 60), text: text_(n.text, 10000) }));
    if (Array.isArray(r.hist)) rec.hist = r.hist.filter(s => stages.includes(s)).slice(0, 20);
    all[id] = rec;
  }
  if (!Object.keys(all).length) throw new Error('ファイルの中に会社の記録がありませんでした。');
  return all;
}

// 「2027-02-31」のような、ない日付も断る
function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
const isTime = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || '');
const nextDay = due => new Date(Date.parse(due + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const plain = date => date.replaceAll('-', '');
const eventTitle = c => `${c.name}：${c.next || '締切・予定日'}`;

// 時刻のある予定の、始まりと終わり（1時間後）。23時台は日付をまたぐ
function clock(c) {
  const h = Number(c.time.slice(0, 2)), rest = c.time.slice(3) + '00', pad = n => String(n).padStart(2, '0');
  return [`${plain(c.due)}T${pad(h)}${rest}`, h === 23 ? `${plain(nextDay(c.due))}T00${rest}` : `${plain(c.due)}T${pad(h + 1)}${rest}`];
}

// iCalendar形式（.ics）。iPhone、Google、Outlookのどのカレンダーでも読める共通の形
function makeCalendar(list, now = new Date()) {
  const safe = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//jikulog//JA', 'CALSCALE:GREGORIAN'];
  for (const c of list) {
    lines.push('BEGIN:VEVENT',
      `UID:${c.id}@jikulog`,                 // 同じ会社は同じ番号。入れ直すと上書きされるカレンダーが多い
      `DTSTAMP:${stamp}`,
      ...(c.time ? [`DTSTART:${clock(c)[0]}`, `DTEND:${clock(c)[1]}`]
        : [`DTSTART;VALUE=DATE:${plain(c.due)}`, `DTEND;VALUE=DATE:${plain(nextDay(c.due))}`]), // 終日の予定は、終わりを「次の日」と書く決まり
      `SUMMARY:${safe(eventTitle(c))}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${safe(eventTitle(c))}`, c.time ? 'TRIGGER:-P1D' : 'TRIGGER:-PT15H', 'END:VALARM', // 前日の同じ時刻か、終日なら前日の9時に知らせる
      'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
// 1行は75バイトまでという決まりなので、長い行は折り返す。日本語は1文字3バイト
function fold(line) {
  const size = new TextEncoder();
  let out = '', bytes = 0;
  for (const ch of line) {
    const n = size.encode(ch).length;
    if (bytes + n > 74) { out += '\r\n '; bytes = 1; }
    out += ch; bytes += n;
  }
  return out;
}

const googleCalendarUrl = c => 'https://calendar.google.com/calendar/render?action=TEMPLATE'
  + `&text=${encodeURIComponent(eventTitle(c))}&dates=${c.time ? clock(c).join('/') + '&ctz=Asia/Tokyo' : plain(c.due) + '/' + plain(nextDay(c.due))}`;

// ブラウザの中で作った文字をファイルとして保存させる
function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
