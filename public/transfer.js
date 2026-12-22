// 記録をファイルに書き出す・読み込む係と、締切をカレンダー用に変える係。
// 画面には触らず、受け取った値を変換して返すだけにしてある（tests/check.js で確かめやすい）。

const BACKUP_KIND = 'jikulog-backup';

function makeBackup(records, now = new Date()) {
  return JSON.stringify({ kind: BACKUP_KIND, version: 1, savedAt: now.toISOString(), records }, null, 1);
}

// 読み込むファイルは壊れていたり、書き換えられていたりするかもしれない。
// 知っている項目だけを、決めた型と長さで取り出し、ほかは捨てる
function readBackup(text, stages, reasons) {
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('ジクログの記録ファイルではないようです。'); }
  if (!data || data.kind !== BACKUP_KIND || !data.records || typeof data.records !== 'object') throw new Error('ジクログの記録ファイルではないようです。');
  if (data.version !== 1) throw new Error('新しい版のジクログで作られたファイルです。ページを開き直してから試してください。');
  const LENGTH = { name: 80, biz: 300, place: 60, url: 400, next: 100, note: 1000, why: 300 };
  const all = {};
  for (const [id, r] of Object.entries(data.records)) {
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
const nextDay = due => new Date(Date.parse(due + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const plain = date => date.replaceAll('-', '');
const eventTitle = c => `${c.name}：${c.next || '締切・予定日'}`;

// iCalendar形式（.ics）。iPhone、Google、Outlookのどのカレンダーでも読める共通の形
function makeCalendar(list, now = new Date()) {
  const safe = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//jikulog//JA', 'CALSCALE:GREGORIAN'];
  for (const c of list) {
    lines.push('BEGIN:VEVENT',
      `UID:${c.id}@jikulog`,                 // 同じ会社は同じ番号。入れ直すと上書きされるカレンダーが多い
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${plain(c.due)}`,
      `DTEND;VALUE=DATE:${plain(nextDay(c.due))}`, // 終日の予定は、終わりを「次の日」と書く決まり
      `SUMMARY:${safe(eventTitle(c))}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${safe(eventTitle(c))}`, 'TRIGGER:-PT15H', 'END:VALARM', // 前日の9時に知らせる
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
  + `&text=${encodeURIComponent(eventTitle(c))}&dates=${plain(c.due)}/${plain(nextDay(c.due))}`;

// ブラウザの中で作った文字をファイルとして保存させる
function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
