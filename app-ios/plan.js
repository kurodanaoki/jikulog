// iPhone版の計算だけの係。画面にも端末にも触らず、受け取った値から答えを出す（tests/check.js で確かめやすい）

// 32ビットの検算。途中で切れたり化けたりしたファイルを見分けるためと、通知の番号を作るために使う
function sumOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
// ファイルの1行目に、何回目の書き込みか、長さ、検算を書く
const packFile = (n, text) => `jikulog ${n} ${text.length} ${sumOf(n + text)}\n${text}`;
function unpackFile(raw) {
  const [, n, size, sum] = /^jikulog (\d+) (\d+) (\d+)\n/.exec(raw) || [], text = raw.slice(raw.indexOf('\n') + 1);
  return n && text.length === +size && sumOf(n + text) === +sum ? { n: +n, text } : null;
}

// 予定から、知らせる時刻と文を作る。締切は前日20時と当日8時、時刻のある予定は前日20時と2時間前
// 早い朝の締切は、8時に知らせても間に合わないので、2時間前にする
const NOTICE_MAX = 60; // iOSが1つのアプリに許すのは64件まで
function noticePlan(events, noName, now = new Date()) {
  const list = [], used = new Set(), day = d => [d.getFullYear(), d.getMonth(), d.getDate()].join();
  for (const e of events) {
    const [y, m, d] = e.date.split('-').map(Number), [hour, min] = e.time ? e.time.split(':').map(Number) : [0, 0];
    const start = new Date(y, m - 1, d, hour, min);
    const early = e.time && (!e.due || e.time < '09:00');
    const times = { eve: new Date(y, m - 1, d - 1, 20), near: early ? new Date(start - 2 * 3600000) : new Date(y, m - 1, d, 8) };
    for (const [kind, at] of Object.entries(times)) {
      if (at - now < 5000) continue; // 過ぎた時刻を渡すと、iOSはその場ですぐ鳴らす
      const when = `${day(at) === day(start) ? '今日' : '明日'} ${m}月${d}日（${'日月火水木金土'[start.getDay()]}）${e.time || ''}${!e.time ? '' : e.due ? 'まで' : 'から'}`;
      const what = e.due ? '締切' : e.meet ? '面接や説明会' : '予定';
      let id = sumOf([e.c, e.e, kind].join('|')) >>> 1 || 1; // 通知の番号は32ビットの整数と決まっている。同じ予定はいつも同じ番号になる
      while (used.has(id)) id = id % 0x7fffffff + 1;
      used.add(id);
      list.push({ id, title: noName ? `${what}があります` : `${e.name}：${e.title}`, body: noName ? `${when}。会社名はアプリで見られます` : when,
        schedule: { at }, sound: 'default', extra: { c: e.c } }); // 音は、名前を渡さないと鳴らない。ない名前なら、いつもの通知音になる
    }
  }
  return list.sort((a, b) => a.schedule.at - b.schedule.at).slice(0, NOTICE_MAX);
}

// iPhoneのカレンダーの追加画面に渡す値。終日の予定は、始まりと終わりを同じ日にする（翌日にすると2日間の予定になりうる）
function calendarEvent(c, title) {
  const [y, m, d] = c.due.split('-').map(Number), [hour, min] = c.time ? c.time.split(':').map(Number) : [0, 0];
  const start = new Date(y, m - 1, d, hour, min).getTime();
  return { title, startDate: start, endDate: c.time ? start + 3600000 : start, isAllDay: !c.time, firstReminderMinutes: c.time ? 24 * 60 : 15 * 60 };
}
