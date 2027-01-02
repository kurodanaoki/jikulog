{
// ===== 決まりごと =====
const REASONS = ['事業内容', '職種・技術', '勤務地', '働き方', '給与・待遇', '人・雰囲気', '成長できるか', '安定性'];
const STAGES = ['気になる', '応募準備', '書類提出済み', '面接中', '内定', '終了'];

const $ = id => document.getElementById(id);
const main = $('main');
const native = window.native; // iPhone版だけにある係（app-ios/native.js）。Webでは空
// 元に戻せないことの前に確かめる。iPhone版では、日本語のボタンが付いた小窓を出す
const sure = async (text, ok) => (native ? native.ask(text, ok) : confirm(text));
// 入力された文字をそのままHTMLに混ぜると壊れるので、記号を無害な形に置き換える
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ===== アプリの状態 =====
let store = null;
let records = null;   // 保存済みの記録 {id: 記録}。nullは「まだ読めていない」
let asking = null;    // いま理由を聞いている会社のid
let undo = null;      // 1つ戻すための控え {id, before}
let editing = null;   // 編集中の会社のid（nullなら新規追加）
let dragging = false;
let askFrom = '';     // 会社のページから理由を直しに来たときの、帰り先

// ===== データの取り出し =====
// 最初から入っている会社は、触るまで保存しない。触った分だけ記録を上に重ねる。
function companies() {
  const list = STARTER.map((c, i) => ({ status: 'deck', at: i, ...c, ...records[c.id] }));
  for (const id in records) if (/^[sc]-/.test(id) && !STARTER.some(c => c.id === id)) list.push({ ...records[id], id });
  return list.map(shape).filter(c => c.status !== 'gone');
}
// 足りない項目を補う。前の版は締切を1つしか持てなかったので、予定の一覧に直して読む
function shape({ due, next, ...c }) {
  if (next && !due && !c.events) c.note = [c.note, `次にやること：${next}`].filter(Boolean).join('\n'); // 日付のない「次にやること」はメモに移す
  const events = c.events || (due ? [{ id: 'old', date: due, time: '', title: next || '締切', done: false }] : []);
  const notes = [...c.notes || []].sort((a, b) => (b.date || '').localeCompare(a.date || '')); // 新しい記録を上に
  return { ...c, reasons: c.reasons || [], notes, hist: c.hist || (c.stage ? [c.stage] : []), events: [...events].sort((a, b) => order(a).localeCompare(order(b))), scores: c.scores || {} };
}
// 予定を並べるための文字。日程が決まっていないものは最後になる
const order = e => (e.date || '9999') + (e.time || '99');
const weights = () => records['w-axis']?.weights || {};   // 会社くらべの重み
const sheets = () => Object.entries(records).filter(([id]) => id.startsWith('e-')).map(([id, r]) => ({ ...r, id })).sort((a, b) => b.at - a.at);
const isOver = c => c.stage === '終了';
const comingUp = c => (isOver(c) ? null : c.events.find(e => !e.done));   // その会社の、次の予定
// 進行中の会社の予定を、日付順に1列に並べる。日程が決まっていないものは分けて扱う
const allEvents = () => companies().filter(c => c.status === 'like' && c.stage !== '終了').flatMap(c => c.events.map(e => ({ ...e, c }))).sort((x, y) => order(x).localeCompare(order(y)));
const agenda = () => allEvents().filter(e => e.date);
const undecided = () => allEvents().filter(e => !e.date && !e.done);
const find = id => companies().find(c => c.id === id);
// 自分で足した会社を新しい順で先に、「あとで」にした会社を最後に出す
const given = c => c.id.startsWith('s-');
// 自分で会社を入れた人には、見本の会社を混ぜない。見たいときだけ出す
let samples = false;
const showSamples = () => samples || !Object.keys(records).some(id => id.startsWith('c-'));
// ただし、見送りから自分で戻した会社（later が 0）は隠さない。押したのに、どこにも見えなくなるため
const tucked = c => given(c) && !showSamples() && records[c.id]?.later !== 0;
const samplesLeft = () => companies().filter(c => c.status === 'deck' && tucked(c)).length;
const deck = () => companies().filter(c => c.status === 'deck' && !tucked(c))
  .sort((a, b) => (a.later || 0) - (b.later || 0) || given(a) - given(b) || (given(a) ? a.at - b.at : b.at - a.at));
// 全角と半角、大文字と小文字の違いを無くしてから比べる（「NTT」で「ＮＴＴ」も見つかる）
const norm = s => s.normalize('NFKC').toLowerCase();

// インターンと本選考を分けて同じ会社を2つ入れると、名前だけでは選び間違える。そのときだけ区分を後ろに付ける
const label = c => (c.course && Object.entries(records).some(([id, x]) => id !== c.id && x.status === 'like' && norm(x.name || '') === norm(c.name)) ? `${c.name}（${c.course}）` : c.name);

// 保存の仕事をして、できたら true。できなければ知らせる
async function write(job) {
  try {
    await job();
    stamp('jikulog-changed', Date.now());
    if (!stamp('jikulog-since')) stamp('jikulog-since', Date.now());
    // 記録がたまってきたら、容量が足りないときに勝手に消さないよう、ブラウザに頼む（聞くのは1回だけ）
    if (!native && Object.keys(records).filter(id => id.startsWith('c-')).length >= 3 && !stamp('jikulog-persist')) { stamp('jikulog-persist', 1); navigator.storage?.persist?.().catch(() => {}); }
    return true;
  }
  catch { toast(store.failed); return false; }
}
// ほかのタブで直した分を、古い控えで消さないように、書く直前に読み直す
const refresh = () => { records = store?.now?.() || records; };
async function save(id, change) {
  refresh();
  // 「1つ戻す」は会社の記録を丸ごと前に戻す。判断の後に予定などを足していたら、それまで消えるので戻せなくする
  if (undo && undo.id === id && !change.status && !Object.keys(change).every(k => k === 'reasons' || k === 'why')) undo = null;
  const { id: _, ...rec } = { ...find(id), ...change };
  if (!rec.name) { render(true); toast('この会社は、別の画面で削除されています。'); return false; }
  // どの段階まで進んだかを残しておく。「終了」にした後も、通過率を計算できるようにするため
  // 段階を前に戻したときは押し間違いの訂正とみなし、それより先の記録を消す
  if (rec.status === 'like' && rec.stage && rec.hist.at(-1) !== rec.stage) {
    const past = rec.stage === '終了' ? rec.hist : rec.hist.filter(s => s !== '終了' && STAGES.indexOf(s) <= STAGES.indexOf(rec.stage));
    rec.hist = [...new Set([...past, rec.stage])];
  }
  if (rec.stage !== '終了') delete rec.end;
  if (!rec.course) delete rec.course;
  return write(() => store.save(id, rec));
}
const putBack = (id, before) => write(() => (before ? store.save(id, before) : store.remove(id)));

// 締切まであと何日か（時刻のずれを避けるため、その日の0時どうしを比べる）
function daysLeft(due) {
  const [y, m, d] = due.split('-').map(Number);
  const now = new Date();
  return Math.round((new Date(y, m - 1, d) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}
function dueText(due) {
  const n = daysLeft(due);
  return n < 0 ? `${-n}日過ぎています` : n === 0 ? '今日' : n === 1 ? '明日' : `あと${n}日`;
}
// 日が過ぎた予定と、今日のうちで時刻が過ぎた予定
const isLate = e => daysLeft(e.date) < 0 || (daysLeft(e.date) === 0 && !!e.time && e.time < new Date().toTimeString().slice(0, 5));
const leftText = e => (isLate(e) && daysLeft(e.date) === 0 ? '過ぎています' : dueText(e.date));
const dateText = due => { const [, m, d] = due.split('-').map(Number); return `${m}月${d}日`; };

// ===== 部品 =====
// アイコン。線の太さをそろえた24×24の図形
const ICONS = {
  back: 'm14.5 5-7 7 7 7', next: 'm9.5 5 7 7-7 7', plus: 'M12 5v14M5 12h14', x: 'm6 6 12 12M18 6 6 18', check: 'm5 12.5 4.5 4.5L19 7',
  heart: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z', later: 'M12 7.5V12l3 2M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Z',
  work: 'M4 8.5h16v11H4zM9 8.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2.5M4 13h16', pin: 'M12 20.5s-6.5-5.4-6.5-10.3a6.5 6.5 0 0 1 13 0c0 4.900-6.5 10.300-6.5 10.300ZM12 8a2.200 2.200 0 1 1 0 4.400A2.200 2.200 0 0 1 12 8Z',
  memo: 'M6 4h12v16H6zM9 8.500h6M9 12h6M9 15.500h3.500', out: 'M13 5h6v6M19 5l-8 8M17 14v5H5V7h5', undo: 'M9 6 5 10l4 4M5 10h9a5 5 0 0 1 0 10h-3',
  sort: 'M8 5v14M8 19l-3.500-3.500M8 19l3.500-3.500M16 19V5M16 5l-3.500 3.500M16 5l3.500 3.500',
  list: 'M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.010M4.500 12h.010M4.500 17.500h.010', board: 'M4 5h4.500v14H4zM10 5h4.500v9H10zM16 5h4v6h-4z',
  cal: 'M4.500 6h15v13.500h-15zM4.500 10.500h15M8.500 3.500V7M15.500 3.500V7', bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4', search: 'M11 5a6 6 0 1 1 0 12 6 6 0 0 1 0-12ZM15.500 15.500 20 20',
  copy: 'M8.500 8.500h11v11h-11zM15.500 8.500v-4h-11v11h4', edit: 'm5 19 .8-4L15.500 5.300l3.200 3.200L9 18.200z', star: 'm12 3.800 2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800Z',
};
const ico = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
// 「さがす」のカードだけに付ける、頭文字の四角。同じ会社はいつも同じ色になる
const TILES = ['#2f6f9f', '#a3513d', '#3b7a57', '#6b5aa6', '#8a6a1f', '#3f6673', '#a04668', '#4d5b8c'];
const logo = name => {
  const bare = String(name).replace(/^(株式会社|合同会社|有限会社)\s*/, ''), n = [...bare].reduce((a, ch) => a * 31 + ch.codePointAt(0) >>> 0, 7);
  return `<span class="logo" style="background:${TILES[n % TILES.length]}" aria-hidden="true">${esc([...bare][0] || '')}</span>`;
};
const shortStage = s => (s === '書類提出済み' ? '書類提出' : s);
const stageMark = (stage, text = shortStage(stage)) => `<span class="mark s${STAGES.indexOf(stage)}">${text}</span>`;
// どの段階まで進んだか。「終了」は、その前の段階で見る
const reached = c => Math.max(0, ...[...c.hist, c.stage].filter(s => s !== '終了').map(s => STAGES.indexOf(s)));
// 終わった会社は、どこで終わったかを書く
const overText = c => (c.end === '辞退した' ? '辞退' : ['応募前に終了', '応募前に終了', '書類で終了', '面接で終了', '内定後に終了'][reached(c)]);
const page = c => `#c-${esc(c.id.replace('-', '_'))}`;
const brief = c => page(c).replace('#c-', '#p-');
const empty = (icon, title, text, more = '') => `<div class="empty">${ico(icon)}<h2>${title}</h2><p>${text}</p>${more}</div>`;
const pressed = (attrs, on, text) => `<button ${attrs} aria-pressed="${!!on}">${text}</button>`;

// 予定の種類。締切（それまでに出す）か、体を空ける予定（面接、説明会）かで、出し方と次にすることが変わる
const isDue = title => /締|〆|期限|提出/.test(title);
const isMeet = title => !isDue(title) && /面接|面談|ディスカッション|GD|説明会|セミナー|座談会|インターン|ジョブ/.test(title);
const isEs = title => /(^|[^a-z])es(?![a-z])|エントリー/i.test(title); // 「WEB TEST」の中の ES は数えない
const shortKind = title => (isEs(title) ? 'ES' : /テスト|test|SPI|適性/i.test(title) ? 'テスト' : /面接|面談/.test(title) ? '面接' : /ディスカッション|GD/.test(title) ? 'GD' : /説明会|セミナー/.test(title) ? '説明会' : /内定|承諾/.test(title) ? '返事' : /結果/.test(title) ? '結果' : [...title].slice(0, 3).join(''));

// 日付の柱。一覧の左端にいつも同じ幅で通す。近い日は日だけを大きく、離れた日は月も書く。
// 前の行と同じ日なら書かない（same）。読み上げには、どの行にも日付を渡す
const weekday = key => { const [y, m, d] = key.split('-').map(Number); return '日月火水木金土'[new Date(y, m - 1, d).getDay()]; };
function pillar(date, same) {
  const n = daysLeft(date), [, m, d] = date.split('-').map(Number), near = n >= 0 && n < 7;
  return `<span class="day ${n ? '' : 'now'} ${near ? '' : 'far'}">${same ? '' : `<span aria-hidden="true"><b>${near && m === new Date().getMonth() + 1 ? d : `${m}/${d}`}</b><small>${weekday(date)}</small></span>`}<span class="sr">${dateText(date)}（${weekday(date)}）</span></span>`;
}
const slot = (c, e) => `<button class="slot" data-event="${e ? esc(e.id) : ''}" data-id="${esc(c.id)}" aria-label="${esc(c.name)}${e ? `の${esc(e.title)}の日付を入れる` : 'の締切や面接を入れる'}">${ico('plus')}</button>`;
// 残り日数。数字だけを大きくして、縦に比べられるようにする
function leftHtml(e) {
  const n = daysLeft(e.date), late = isLate(e);
  return `<b class="days ${n <= 3 ? 'near' : ''}">${late ? (n ? `<b>${-n}</b>日過ぎ` : '過ぎました') : n < 2 ? `<b class="word">${n ? '明日' : '今日'}</b>` : `あと<b>${n}</b>日`}</b>`;
}
const eventText = e => `${e.time ? `<b class="time">${e.time}</b> ` : ''}${esc(e.title)}`;

// ===== さがす画面（カードをめくる） =====
function viewCards() {
  if (asking && find(asking)) return viewAsk(find(asking));
  asking = null;
  const list = deck(), more = samplesLeft();
  const samples = more ? `<button class="link" data-do="samples">見本の${more}社も見る</button>` : '';
  if (!list.length && native && !companies().length) return empty('work', 'まだ会社がありません', '気になる会社の名前を入れると、1社ずつカードになり、左右に分けて決められます。', `<div class="row"><button class="btn main" data-do="bulk">会社をまとめて追加</button></div>${trialLink()}`);
  if (!list.length) return empty('work', '全部の会社を見終わりました', '気になる会社を足すと、ここに並びます。', `<div class="row"><button class="btn main" data-do="bulk">会社をまとめて追加</button>${undo ? '<button class="btn" data-do="undo">1つ戻す</button>' : ''}</div>${samples}`);
  const c = list[0];
  return `<div class="count-row"><span class="sub">残り<b>${list.length}</b>社</span>${samples}<button class="link" data-do="bulk">${ico('plus')}まとめて追加</button></div>
  <div class="stack" data-left="${Math.min(list.length - 1, 2)}">
    <article class="card" id="card" tabindex="0" aria-label="${esc(c.name)}のカード。右矢印で気になる、左矢印で見送り">
      <span class="stamp yes" aria-hidden="true">気になる</span><span class="stamp no" aria-hidden="true">見送り</span>
      <div class="card-top">${logo(c.name)}<div><h2>${esc(c.name)}</h2><p class="sub">${esc([c.field, c.place].filter(Boolean).join('　')) || '業界と勤務地は、まだ書かれていません'}</p></div></div>
      <p class="biz">${esc(c.biz) || '何をしている会社かは、まだ書かれていません'}</p>
      ${c.note ? `<p class="note sub">${esc(c.note)}</p>` : ''}
      ${fixUrl(c.url) ? `<a class="link" href="${esc(fixUrl(c.url))}" target="_blank" rel="noopener">公式サイト${ico('out')}</a>` : ''}
    </article></div>
  <div class="choose"><button data-do="pass"><i>${ico('x')}</i>見送り</button><button data-do="later" ${list.length > 1 ? '' : 'disabled'}><i>${ico('later')}</i>あとで</button><button data-do="like"><i>${ico('heart')}</i>気になる</button></div>
  <div class="count-row" style="justify-content:center"><button class="link" data-do="undo" ${undo ? '' : 'disabled'}>${ico('undo')}1つ戻す</button></div>`;
}

// 決めた直後に理由を聞く画面
function viewAsk(c) {
  const like = c.status === 'like';
  return `<section class="ask ${like ? 'like' : 'pass'}">
    <p class="ask-top">${stageMark(STAGES[like ? 2 : 0], like ? '気になる' : '見送り')}<strong>${esc(c.name)}</strong></p>
    <h2>${like ? 'どこが気になりましたか？' : 'どこが合いませんでしたか？'}</h2>
    <div class="chips">${REASONS.map(r => pressed(`data-reason="${r}"`, c.reasons.includes(r), r)).join('')}</div>
    <label for="why">ひとこと（任意）</label>
    <textarea id="why" rows="2" maxlength="300" placeholder="${like ? '例：自分が使っているサービスを作れる' : '例：転勤が多そう'}">${esc(c.why)}</textarea>
    <div class="row"><button class="btn main wide" data-do="next">${askFrom ? '保存して戻る' : '次の会社へ'}</button></div>
    <div class="count-row" style="justify-content:center"><button class="link" data-do="undo" ${undo && undo.id === c.id ? '' : 'hidden'}>${ico('undo')}判断を取り消す</button></div>
  </section>`;
}
async function decide(status) {
  const c = deck()[0];
  if (!c) return;
  undo = { id: c.id, before: records[c.id] || null };
  asking = c.id;
  native?.tap();
  if (!await save(c.id, { status, at: Date.now(), stage: c.stage || STAGES[0], reasons: [], why: '' })) { undo = null; asking = null; render(true); } // 保存できなければカードに戻す
}
// ひとことは、書いている途中でも控える。閉じたり読み直したりしても消えないように
let whyTimer;
function saveWhy() {
  clearTimeout(whyTimer);
  const c = asking && $('why') && find(asking), why = $('why')?.value.trim();
  if (c && why !== (c.why || '')) return save(asking, { why });
}

// ===== 選考画面 =====
let boardView = 'list'; // list=一覧 / kanban=段階ごと
let only = '';          // 一覧を1つの段階に絞る。空なら全部
let course = '';        // インターンか本選考に絞る。空なら全部
let tuning = false;     // 並べ方の欄を開いているか
let finding = false;    // 探す欄を開いているか
const stars = c => `<span class="rate" role="group" aria-label="志望度">${[1, 2, 3, 4, 5].map(n => `<button class="${n <= (c.rate || 0) ? 'on' : ''}" data-rate="${n}" data-id="${esc(c.id)}" aria-label="志望度${n}" aria-pressed="${n === c.rate}">${ico('star')}</button>`).join('')}</span>`;
const whenText = e => (e.date ? dateText(e.date) + (e.time ? ` ${e.time}` : '') : '日程未定');

// 通過率。結果を待っている会社と、結果が出る前に辞退した会社は、分母に入れない
function progress(like) {
  const at = n => like.filter(c => reached(c) >= n);
  const applied = at(2), passed = at(3), offers = at(4);
  const decided = applied.filter(c => passed.includes(c) || (isOver(c) && c.end !== '辞退した')).length;
  return { applied: applied.length, passed: passed.length, offers: offers.length, rate: decided >= 3 ? Math.round(passed.length / decided * 100) : null }; // 2社までの割合は、運と区別できない
}
// インターンと本選考を分けている人には、数も分けて出す
function statsLine(like) {
  const rows = like.some(c => c.course) ? [...COURSES, ''].map(k => [k || '区分なし', like.filter(c => (c.course || '') === k)]) : [['', like]];
  const text = rows.map(([name, list]) => [name, progress(list)]).filter(([, p]) => p.applied)
    .map(([name, p]) => `<p class="stats ${name ? 'named' : ''}">${name ? `<span>${name}</span>` : ''}${[['応募', p.applied], ['書類通過', p.passed], ['内定', p.offers], ...(p.rate === null ? [] : [['書類通過率', p.rate + '%']])].map(([t, v]) => `<i>${t}<b>${v}</b></i>`).join('')}</p>`);
  return text.join('');
}

function viewBoard() {
  const like = companies().filter(c => c.status === 'like');
  const pass = companies().filter(c => c.status === 'pass').sort((x, y) => y.at - x.at);
  if (course && !like.some(c => c.course === course)) course = '';
  const at = c => c.stage || STAGES[0], picked = like.filter(c => !course || c.course === course), inStage = s => picked.filter(c => at(c) === s); // 段階の件数は、区分で絞ったあとの数
  if (only && !inStage(only).length) only = '';
  const passed = pass.length ? `<details><summary>見送った会社<small>${pass.length}</small></summary><ul class="list">${pass.map(c => `<li class="passed"><div><strong>${esc(c.name)}</strong><span class="sub">${esc([c.reasons.join('、'), c.why].filter(Boolean).join('：')) || '理由は未記入'}</span></div>
      <button class="link" data-back="${esc(c.id)}" aria-label="${esc(c.name)}をカードに戻す">戻す</button></li>`).join('')}</ul></details>` : '';
  if (!like.length) return empty('work', '選考中の会社は、まだありません', '会社名と次の締切を入れると、近い順にここに並びます。', '<div class="row"><button class="btn main" data-do="add">会社を追加</button><button class="btn" data-do="bulk">まとめて追加</button></div>' + (native ? trialLink() : '<a class="link" href="#cards">見本の会社を見て、自分の軸をさがす</a>')) + passed;
  const search = finding || word;
  return `${search ? `<div class="search">${ico('search')}<input id="co-find" type="search" value="${esc(word)}" autocomplete="off" aria-label="会社名、業界、勤務地で探す" placeholder="会社名、業界、勤務地で探す"></div>` : ''}
    <div class="tools"><div class="filter" role="group" aria-label="段階で絞る">${boardView === 'list' ? pressed('data-only=""', !only, `すべて<small>${picked.length}</small>`) + STAGES.filter(s => inStage(s).length).map(s => pressed(`data-only="${s}"`, only === s, `${shortStage(s)}<small>${inStage(s).length}</small>`)).join('') : '<span class="sub">矢印で段階が動きます。終了は会社の名前を押してから</span>'}</div>
      <button class="icon ${course || sortBy !== 'due' || boardView !== 'list' ? 'set' : ''}" data-do="tune" aria-expanded="${tuning}" aria-label="並べ方">${ico('sort')}</button></div>
    ${tuning ? `<div class="tune"><div><label for="co-sort">並べ替え</label><select id="co-sort">${Object.entries(SORTS).map(([k, [t]]) => `<option value="${k}" ${k === sortBy ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div role="group" aria-label="見せ方"><span>見せ方</span><span class="seg">${pressed('data-view="list"', boardView === 'list', '一覧')}${pressed('data-view="kanban"', boardView === 'kanban', '段階ごと')}</span></div>
      ${like.some(c => c.course) ? `<div role="group" aria-label="区分"><span>区分</span><span class="seg">${['', ...COURSES].map(k => pressed(`data-course="${k}"`, course === k, k || 'すべて')).join('')}</span></div>` : ''}</div>` : ''}
    ${course && !tuning ? `<p class="only">${course}だけを出しています<button class="link" data-course="">すべて出す</button></p>` : ''}
    <div id="co-list">${boardList()}</div>${passed}${statsLine(like)}`;
}
// 並べ替え。どれを選んでも、終わった会社は後ろに置く
let word = '', sortBy = 'due';
const nothing = '<div class="hintbox">見つかりませんでした。<br><button class="link" data-do="unsearch">検索をやめる</button></div>';
const dueKey = c => { const e = comingUp(c); return e ? order(e) : '99999'; };
const byDue = (x, y) => dueKey(x).localeCompare(dueKey(y)) || (y.rate || 0) - (x.rate || 0) || y.at - x.at;
const pointOf = c => scoreOf(c.scores, weights(), REASONS).point ?? -1;
const SORTS = { due: ['締切が近い順', byDue], rate: ['志望度の高い順', (x, y) => (y.rate || 0) - (x.rate || 0) || byDue(x, y)], point: ['点数の高い順', (x, y) => pointOf(y) - pointOf(x) || byDue(x, y)], add: ['新しい順', (x, y) => y.at - x.at] };

const prepText = e => `${ico('memo')}${/説明会|セミナー/.test(e.title) ? '始まる前に見る' : '面接の前に見る'}${ico('next')}`;
// 一覧の行。c は会社、e はその予定（なければ日付の柱が空き枠になり、押すと予定を入れられる）
function boardRow(c, e, same, prep) {
  const over = isOver(c), dated = e?.date && !over, late = dated && isLate(e);
  const point = sortBy === 'point' ? pointOf(c) : -1, stage = over ? stageMark('終了', overText(c)) : stageMark(c.stage || STAGES[0]);
  const mine = `${c.rate ? `<span class="score" aria-label="志望度${c.rate}">${ico('star')}${c.rate}</span>` : ''}${point >= 0 ? `<span class="score">${point}点</span>` : ''}`;
  return `<li class="co-row ${over ? 'done' : ''} ${same ? 'same' : ''}">${dated ? '' : over ? '<span class="day"></span>' : slot(c, e)}
    <a class="who" href="${page(c)}" ${onCompany(location.hash) && page(c).slice(2) === location.hash.slice(2) ? 'aria-current="true"' : ''}>${dated ? pillar(e.date, same) : ''}<span class="what"><span class="name"><strong>${esc(over ? label(c) : c.name)}</strong>${mine}</span>
      <span class="under">${over ? '' : dated ? eventText(e) : e ? `${esc(e.title)}（日程未定）` : esc(c.field) || '予定なし'}${c.course && !over ? `<small>${esc(c.course)}</small>` : ''}</span></span><span class="left">${dated ? leftHtml(e) : ''}${stage}</span></a>
    ${late ? `<label class="check"><input type="checkbox" data-check="${esc(e.id)}" data-id="${esc(c.id)}" aria-label="${esc(c.name)}の${esc(e.title)}を済みにする"></label>` : ''}
    ${prep ? `<a class="prep" href="${brief(c)}">${prepText(e)}</a>` : ''}</li>`;
}
// 日付順の行を並べる。同じ日が続くときは、2つ目から日付を書かない
const rows = (list, row) => list.map((x, i) => row(x, i > 0 && !!x.e?.date && list[i - 1].e?.date === x.e.date)).join('');
const band = (title, n, more = '') => `<h2 class="band">${title}<small>${n}</small>${more}</h2>`;
const WEEK = 7; // 「今週」は今日から7日間。日曜に開いても、月曜の締切が先へ押し出されない
function boardList() {
  const like = companies().filter(c => c.status === 'like' && (!course || c.course === course) && norm([c.name, c.field, c.place, c.biz, c.note].join(' ')).includes(norm(word)));
  if (!like.length) return nothing;
  like.sort((x, y) => isOver(x) - isOver(y) || SORTS[sortBy][1](x, y));
  const at = c => c.stage || STAGES[0], inStage = s => like.filter(c => at(c) === s);
  if (boardView === 'kanban') {
    // 矢印で「終了」まで送ると、通っていない面接や内定も通ったことになり、通過率が狂う。矢印は内定まで、終了から戻すときは進んでいた段階へ
    const mini = i => c => { const e = comingUp(c), prev = isOver(c) ? reached(c) : i - 1; return `<article class="mini" draggable="true" data-id="${esc(c.id)}"><a href="${page(c)}">${esc(label(c))}</a>${e ? `<p>${whenText(e)} ${esc(e.title)}</p>` : ''}
          <div class="moves"><button data-move="${prev}" data-id="${esc(c.id)}" ${i ? '' : 'disabled'} aria-label="${esc(c.name)}を前の段階へ">${ico('back')}</button>${e?.date ? leftHtml(e) : ''}<button data-move="${i + 1}" data-id="${esc(c.id)}" ${i < STAGES.length - 2 ? '' : 'disabled'} aria-label="${esc(c.name)}を次の段階へ">${ico('next')}</button></div></article>`; };
    return `<div class="kanban">${STAGES.map((s, i) => `<section class="lane" data-lane="${s}"><h2>${stageMark(s)}<span>${inStage(s).length}</span></h2><div class="lane-in">${inStage(s).map(mini(i)).join('') || '<p class="none">なし</p>'}</div></section>`).join('')}</div>`;
  }
  const shown = like.filter(c => !only || at(c) === only), going = shown.filter(c => !isOver(c)), over = shown.filter(isOver);
  if (!shown.length) return '<p class="hintbox">この段階の会社は、ありません。</p>';
  const done = over.length ? (only || word ? `<ul class="list">${over.map(c => boardRow(c)).join('')}</ul>` : `<details class="ended"><summary>終わった会社<small>${over.length}</small></summary><ul class="list">${over.map(c => boardRow(c)).join('')}</ul></details>`) : '';
  if (sortBy !== 'due') return `<ul class="list flat">${going.map(c => boardRow(c, comingUp(c))).join('')}</ul>${done}`;
  // 締切の順：近い予定は、同じ会社でも1件ずつ1行にする。1社1行だと、過ぎた締切が明日の面接を隠してしまう
  const box = { late: [], week: [], later: [], none: [] };
  for (const c of going) {
    const open = c.events.filter(e => !e.done), dated = open.filter(e => e.date), late = dated.filter(isLate), coming = dated.filter(e => !isLate(e)), week = coming.filter(e => daysLeft(e.date) < WEEK);
    box.late.push(...late.map(e => ({ c, e }))); box.week.push(...week.map(e => ({ c, e })));
    if (!week.length && coming.length) box.later.push({ c, e: coming[0] });
    if (!dated.length) box.none.push({ c, e: open[0] });
  }
  for (const k of ['late', 'week', 'later']) box[k].sort((x, y) => order(x.e).localeCompare(order(y.e)));
  const soon = box.week.find(({ e }) => isMeet(e.title) && daysLeft(e.date) <= 1)?.e; // 次に出る面接か説明会。直前に読む1枚を、ここから直に開けるようにする
  const today = new Date(), until = new Date(today.getFullYear(), today.getMonth(), today.getDate() + WEEK - 1), short = d => `${d.getMonth() + 1}/${d.getDate()}`;
  const part = (key, title, more) => (box[key].length ? `<section class="part ${key}">${band(title, box[key].length, more)}<ul class="list">${rows(box[key], ({ c, e }, same) => boardRow(c, e, same, e && e === soon))}</ul></section>` : '');
  const calm = !word && going.length && !box.week.length && !box.late.length && (box.later.length || box.none.length) ? `<section class="part week">${band('今週', 0, `<span>${short(today)}〜${short(until)}</span>`)}<p class="calm">今週の予定はありません</p></section>` : '';
  return part('late', '過ぎた') + part('week', '今週', `<span>${short(today)}〜${short(until)}</span>`) + calm + part('later', '来週から先') + part('none', '予定なし', '<span>左の枠を押すと、締切を入れられます</span>') + done;
}

// ===== 会社ごとの画面 =====
let tab = 'plan'; // 会社のページで開いているタブ
const justDone = new Set(); // いま済みにした予定。押し間違いに気付けるよう、少しの間は予定の画面に残す
// 予定の1行。会社のページと予定の画面で使う。more には大きく出すときの印（hero）を渡す
const eventRow = (e, c, { same, showName, more = '' } = {}) => `<li class="ev-row ${e.done ? 'done' : ''} ${same ? 'same' : ''} ${more}">${e.date ? pillar(e.date, same) : slot(c, e)}
    <button class="ev" data-event="${esc(e.id)}" data-id="${esc(c.id)}"><strong>${esc(e.title)}</strong><span>${e.time ? `<b class="time">${e.time}</b> ` : ''}${showName ? esc(label(c)) : e.time ? '' : e.date ? '時刻は未定' : '日程未定'}</span></button>
    ${e.done || !e.date || isOver(c) ? '' : leftHtml(e)}
    <label class="check"><input type="checkbox" data-check="${esc(e.id)}" data-id="${esc(c.id)}" ${e.done ? 'checked' : ''} aria-label="${esc(e.title)}を済みにする"></label></li>`;
const web = (url, text) => (fixUrl(url) ? `<a class="btn" href="${esc(fixUrl(url))}" target="_blank" rel="noopener">${text}${ico('out')}</a>` : '');
const reasonText = c => esc([c.reasons.join('、'), c.why].filter(Boolean).join('：'));
function viewCompany(c) {
  const es = sheets().filter(s => s.company === c.id), stage = c.stage || STAGES[0], over = isOver(c), now = over ? reached(c) : STAGES.indexOf(stage);
  const add = (attrs, text) => `<button class="add-row" ${attrs}>${ico('plus')}${text}</button>`;
  // いちばん近い予定を上に大きく出し、下の一覧には残りだけを並べる
  const next = over ? null : c.events.find(e => !e.done && e.date && !isLate(e)) || comingUp(c), rest = c.events.filter(e => e !== next);
  const fact = (name, value) => `<div><dt>${name}</dt><dd class="note">${value || '<span class="sub">まだ書かれていません</span>'}</dd></div>`;
  const body = {
    plan: () => (rest.length ? `<ul class="list">${rows(rest.map(e => ({ e })), ({ e }, same) => eventRow(e, c, { same }))}</ul>` : next ? '' : '<p class="hintbox">ESの締切や面接の日を入れると、近い順に選考の一覧に並びます。</p>') + add(`data-event="" data-id="${esc(c.id)}"`, '予定を追加'),
    memo: () => (c.notes.length ? `<ul class="list">${c.notes.map(m => `<li><button class="memo" data-memo="${esc(m.id)}" data-id="${esc(c.id)}"><strong>${esc(m.title) || '無題'}${m.date ? `<small>${dateText(m.date)}</small>` : ''}</strong><p>${esc(m.text)}</p></button></li>`).join('')}</ul>` : '<p class="hintbox">面接で聞かれたことを残しておくと、次の面接の前に見返せます。</p>') + add(`data-memo="" data-id="${esc(c.id)}"`, '面接・説明会の記録を追加'),
    es: () => (es.length ? `<ul class="list">${es.map(sheetCard).join('')}</ul>` : '<p class="hintbox">この会社のESは、まだありません。</p>') + add(`data-sheet="" data-company="${esc(c.id)}"`, 'ESを書く'),
    info: () => `<dl class="facts"><div><dt>志望度</dt><dd>${stars(c)}</dd></div>${fact('選んだ理由', reasonText(c))}${fact('メモ', esc(c.note))}${fact('事業内容', esc(c.biz))}${fact('業界', esc(c.field))}${fact('勤務地', esc(c.place))}</dl>
      <div class="row pad"><button class="btn" data-ask="${esc(c.id)}">理由を${c.reasons.length ? '直す' : '付ける'}</button>${c.status === 'like' && !over ? `<button class="btn" data-grade="${esc(c.id)}">軸ごとに点を付ける</button>` : ''}<button class="btn" data-edit="${esc(c.id)}">情報を編集</button></div>`,
  };
  const tabs = [['plan', '予定', c.events.filter(e => !e.done).length], ['memo', '面接記録', c.notes.length], ['es', 'ES', es.length], ['info', '会社情報', 0]];
  return `<section class="company">
    <div class="co"><h2>${esc(c.name)}${c.rate ? ` <span class="score" aria-label="志望度${c.rate}">${ico('star')}${c.rate}</span>` : ''}</h2><button class="icon" data-edit="${esc(c.id)}" aria-label="会社の情報を編集">${ico('edit')}</button></div>
    ${fixUrl(c.mypage) || fixUrl(c.url) ? `<div class="co-links">${web(c.mypage, 'マイページ')}${web(c.url, '採用ページ')}</div>` : ''}
    ${next ? `<ul class="list next">${eventRow(next, c, { more: 'hero' })}</ul>${isMeet(next.title) ? `<a class="prep" href="${brief(c)}">${prepText(next)}</a>` : ''}` : ''}
    <div class="steps" role="group" aria-label="選考の段階">${STAGES.slice(0, 5).map((s, i) => `<button class="${i < now ? 'past' : i === now ? (over ? 'past' : 'now') : ''}" data-move="${i}" data-id="${esc(c.id)}" aria-pressed="${s === stage}"><i>${i < now || (over && i === now) ? ico('check') : ''}</i>${shortStage(s)}</button>`).join('')}</div>
    <div class="over">${over ? `<span>選考は終了</span><span class="seg" role="group" aria-label="終わり方">${ENDS.map(t => pressed(`data-end="${t}" data-id="${esc(c.id)}"`, c.end === t, t)).join('')}</span>` : `<span class="seg" role="group" aria-label="区分">${COURSES.map(k => pressed(`data-kind="${k}" data-id="${esc(c.id)}"`, c.course === k, k)).join('')}</span><button class="link" data-move="5" data-id="${esc(c.id)}">選考を終了</button>`}</div>
    <div class="tabs" role="tablist">${tabs.map(([k, name, m]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${name}${m ? `<small>${m}</small>` : ''}</button>`).join('')}</div>
    <div role="tabpanel">${body[tab]()}</div>
  </section>`;
}

// ===== 面接の前に見る1枚 =====
// 選んだ理由、出したES、前に聞かれたことは別々のタブにある。直前に読むものだけを、1本の読み物として並べる
function viewBrief(c) {
  const e = c.events.find(e => !e.done && e.date && !isLate(e) && isMeet(e.title)) || c.events.find(e => !e.done && e.date && !isLate(e));
  const w = weights(), good = REASONS.filter(a => weightOf(w, a) > 1 && c.scores[a] >= 4).sort((a, b) => weightOf(w, b) - weightOf(w, a));
  const es = sheets().filter(s => s.company === c.id && s.a), asked = c.notes.flatMap(m => partOf(m.text, '聞かれたこと')), fix = c.notes.flatMap(m => partOf(m.text, '次に直すこと'));
  const free = c.notes.filter(m => m.text && !/【(聞かれたこと|次に直すこと)】/.test(m.text));
  const others = companies().filter(x => x.id !== c.id && x.status === 'like').flatMap(x => x.notes.map(m => ({ x, m }))).sort((a, b) => (b.m.date || '').localeCompare(a.m.date || '')).flatMap(({ x, m }) => askedIn(m.text).map(q => ({ q, x }))).slice(0, 5);
  const lines = list => `<ul class="lines">${list.map(q => `<li>${esc(q)}</li>`).join('')}</ul>`;
  const part = (title, html) => (html ? `<section><h3>${title}</h3>${html}</section>` : '');
  const missing = [!reasonText(c) && '選んだ理由', !es.length && 'ES', !c.notes.length && '面接記録'].filter(Boolean);
  return `<article class="brief"><h2>${esc(c.name)}</h2>
    ${e ? `<ul class="list next">${eventRow(e, c, { more: 'hero' })}</ul>` : ''}
    ${part('この会社を選んだ理由', reasonText(c) ? `${c.why ? `<p class="lead">${esc(c.why)}</p>` : ''}<p>${esc([...new Set([...c.reasons, ...good])].join('、'))}</p>` : '')}
    ${part('次に直すこと', fix.length ? lines(fix) : '')}
    ${part('前に聞かれたこと', asked.length ? lines(asked) : '')}
    ${free.map(m => part(esc(m.title) || '面接記録', `<p class="note">${esc(m.text)}</p>`)).join('')}
    ${es.map(s => part(s.sent ? '提出したES' : 'ES（下書き）', `${s.q ? `<p class="ask-q">${esc(s.q)}</p>` : ''}<p class="note">${esc(s.a)}</p>`)).join('')}
    ${part('メモ', c.note ? `<p class="note">${esc(c.note)}</p>` : '')}
    ${part('ほかの会社で聞かれたこと', others.length ? `<ul class="lines">${others.map(({ q, x }) => `<li>${esc(q)}<small>${esc(x.name)}</small></li>`).join('')}</ul>` : '')}
    ${missing.length ? `<p class="missing sub">${missing.join('、')}は、まだありません。書いておくと、ここに出ます。</p>` : ''}
    <button class="add-row" data-memo="" data-id="${esc(c.id)}">${ico('plus')}終わったら、記録を書く</button></article>`;
}

// ===== 予定の画面 =====
let month = null; // 矢印で動かした先の月の1日。今月を見ている間は空にしておき、月が変わったらついて行く
let day = '';     // カレンダーで選んでいる日
const iso = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
const shownMonth = () => month || new Date(new Date().getFullYear(), new Date().getMonth(), 1);
// 月のカレンダーと、選んだ日の予定。マスには「何の日か」を短く書く。締切は枠、体を空ける予定は塗り
function calendar() {
  const now = new Date();
  const month = shownMonth();
  const all = agenda(), first = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
  const weeks = Math.ceil((month.getDay() + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i), key = iso(d), list = all.filter(e => e.date === key);
    return `<button data-day="${key}" class="cell ${d.getMonth() === month.getMonth() ? '' : 'out'} ${key === iso(now) ? 'today' : ''}" aria-pressed="${day === key}" aria-label="${dateText(key)}${list.length ? ` ${list.map(e => esc(`${e.c.name} ${e.title}`)).join('、')}` : ' 予定なし'}"><span>${d.getDate()}</span>${list.slice(0, 2).map(e => `<i class="${e.done ? 'done' : isDue(e.title) ? 'k-due' : isMeet(e.title) ? 'k-meet' : ''}">${esc(shortKind(e.title))}<em>${esc(e.c.name)}</em></i>`).join('')}${list.length > 2 ? `<small>+${list.length - 2}</small>` : ''}</button>`;
  }).join('');
  const list = all.filter(e => e.date === day);
  return `<div class="calendar"><div class="month"><h2>${month.getFullYear()}年${month.getMonth() + 1}月</h2><button class="icon" data-month="-1" aria-label="前の月">${ico('back')}</button><button class="icon" data-month="1" aria-label="次の月">${ico('next')}</button></div>
    <div class="grid">${[...'日月火水木金土'].map(w => `<b>${w}</b>`).join('')}${cells}</div></div>
    ${day ? `<section class="picked"><h2 class="band">${dateText(day)}（${weekday(day)}）<span>${daysLeft(day) < 0 ? `${-daysLeft(day)}日前` : dueText(day)}</span></h2>${list.length ? `<ul class="list">${list.map((e, i) => eventRow(e, e.c, { showName: true, same: i > 0 })).join('')}</ul>` : '<p class="calm">予定はありません</p>'}<button class="add-row" data-event="" data-id="" data-date="${day}">${ico('plus')}この日に追加</button></section>` : ''}`;
}
function viewPlan() {
  // 選んでいる日の予定は、カレンダーのすぐ下に出ている。下の一覧に同じものを並べない
  const list = agenda().filter(e => e.date !== day && (!e.done || justDone.has(e.c.id + e.id))), late = list.filter(isLate), soon = list.filter(e => !isLate(e)), open = undecided();
  const box = list => `<ul class="list">${rows(list.map(e => ({ e })), ({ e }, same) => eventRow(e, e.c, { showName: true, same }))}</ul>`;
  return `<section class="plan"><div>${calendar()}</div><div>
    ${late.length ? `<div class="late">${band('過ぎた', late.length)}${box(late)}</div>` : ''}
    ${band('これから', soon.length, withDue().length ? `<button class="link" data-do="calendar">${ico('cal')}カレンダーに書き出す</button>` : '')}
    ${soon.length ? box(soon) : `<p class="calm">${agenda().some(e => e.date === day && !e.done && !isLate(e)) ? '選んだ日のほかに、これからの予定はありません。' : 'これからの予定はありません。日付を押すと、その日に追加できます。'}</p>`}
    ${open.length ? band('日程が決まっていない', open.length) + box(open) : ''}</div></section>`;
}

// ===== ESの画面 =====
let query = '', type = ''; // type は設問の型で絞るとき
const count = s => [...s.replace(/\r?\n/g, '')].length; // 改行は数えない。絵文字なども1文字と数える
// 設問の型。記録に型がない前の版のものは、設問の文から推して見せる
const guessType = q => (/志望|選んだ理由|なぜ当社|興味を持った/.test(q) ? '志望動機' : /学生時代|力を入れ|打ち込|頑張|取り組んだ/.test(q) ? 'ガクチカ' : /自己PR|自己ＰＲ|強み|長所|弱み|短所/.test(q) ? '自己PR' : 'その他');
const typeOf = s => s.type || guessType(s.q || '');
const sentText = s => (s.sent ? `${dateText(s.sent).replace('月', '/').replace('日', '')} 提出` : '');
const sheetCard = s => { const n = count(s.a), co = s.company && find(s.company), over = s.limit && n > s.limit; return `<li class="es"><button data-sheet="${esc(s.id)}"><strong>${esc(s.q) || '設問は未記入'}</strong><p>${esc(s.a)}</p></button>
    <div class="es-foot"><span class="es-co">${co ? esc(label(co)) : s.company ? '削除した会社' : '共通'}</span><span class="${over ? 'err' : ''}"><b>${n}</b>${s.limit ? ` / ${s.limit}` : ''}字${over ? '（超過）' : ''}</span>${s.sent ? `<span class="sent">${sentText(s)}</span>` : ''}
      <span class="es-acts"><button class="link" data-dup="${esc(s.id)}">複製</button><button class="icon" data-copy="${esc(s.id)}" aria-label="回答をコピー">${ico('copy')}</button></span></div></li>`; };
function sheetList() {
  const list = sheets().filter(s => (!type || typeOf(s) === type) && norm([s.q, s.a, find(s.company)?.name].join(' ')).includes(norm(query)));
  return list.length ? `<ul class="list">${list.map(sheetCard).join('')}</ul>` : query || type ? nothing : empty('memo', 'ESはまだありません', 'よく聞かれる設問から書いておくと、ほかの会社でも使い回せます。', '<div class="row"><button class="btn main" data-sheet="">ESを書く</button></div>');
}
function viewSheets() {
  const all = sheets(), of = t => all.filter(s => typeOf(s) === t).length;
  if (type && !of(type)) type = '';
  return `<section>${all.length > 1 || query ? `<div class="search">${ico('search')}<input id="es-find" type="search" value="${esc(query)}" autocomplete="off" aria-label="設問、回答、会社名で探す" placeholder="設問、回答、会社名で探す"></div>
    <div class="tools"><div class="filter" role="group" aria-label="設問の型で絞る">${pressed('data-type=""', !type, `すべて<small>${all.length}</small>`)}${TYPES.filter(of).map(t => pressed(`data-type="${t}"`, type === t, `${t}<small>${of(t)}</small>`)).join('')}</div></div>` : ''}
    <div id="es-list">${sheetList()}</div>${askedList()}</section>`;
}
// 面接の記録から「聞かれたこと」だけを集める。次の面接の前に、まとめて見返せるように
function askedList() {
  const list = companies().filter(c => c.status === 'like').flatMap(c => c.notes.flatMap(m => askedIn(m.text).map(q => ({ q, c, m })))).sort((x, y) => (y.m.date || '').localeCompare(x.m.date || ''));
  return list.length ? `${band('面接で聞かれたこと', list.length)}<ul class="list asked">${list.map(({ q, c, m }) => `<li><button data-memo="${esc(m.id)}" data-id="${esc(c.id)}"><strong>${esc(q)}</strong><span class="sub">${esc(c.name)}${m.title ? `　${esc(m.title)}` : ''}</span></button></li>`).join('')}</ul>` : '';
}

// カレンダーに入れるのは、進行中の会社の、今日以降の予定だけ
const withDue = () => agenda().filter(e => !e.done && daysLeft(e.date) >= 0).map(e => ({ id: `${e.c.id}-${e.id}`, name: label(e.c), next: e.title, due: e.date, time: e.time }));

// ===== 記録の画面 =====
const BACKUP_AT = 'jikulog-backup-at'; // 最後に書き出した日時
const stamp = (key, value) => { try { if (value === undefined) return Number(disk.getItem(key)) || 0; disk.setItem(key, value); } catch {} return 0; };
const daysSince = at => Math.floor((Date.now() - at) / 86400000);
function lastBackup() {
  const at = stamp(BACKUP_AT), days = daysSince(at);
  return !at ? 'まだ書き出していません' : days < 1 ? '24時間以内に書き出しています' : `最後に書き出したのは${days}日前です`;
}
// 記録を守るための案内。選考の一覧の上に、要るときだけ1行で出す
function tip() {
  if (!store?.now || store.blocked) return '';
  const since = stamp(BACKUP_AT) || stamp('jikulog-since'), hid = key => daysSince(stamp(key));
  const strip = (key, text) => `<div class="tip"><a href="#data">${text}</a><button class="icon" data-hide="${key}" aria-label="この案内を閉じる">${ico('x')}</button></div>`;
  // iPhoneのSafariは、7日間そのサイトを触らないと記録を消すことがある。ホーム画面から開いたものは別に数えられる
  if (!native && navigator.standalone === false && !stamp('jikulog-hide-home')) return strip('jikulog-hide-home', 'ホーム画面に追加すると、記録が消えにくくなります');
  if (since && daysSince(since) >= 14 && stamp('jikulog-changed') > since && hid('jikulog-hide-backup') >= 14) return strip('jikulog-hide-backup', `${daysSince(since)}日間、記録を書き出していません`);
  return '';
}
function viewData() {
  const n = Object.keys(records).length, before = store?.before?.(), at = before && new Date(before.at);
  const undoImport = at ? `<button class="link" data-do="before">${ico('undo')}${at.getMonth() + 1}月${at.getDate()}日 ${at.toTimeString().slice(0, 5)}の記録に戻す</button>` : '';
  return `<section class="text">
    ${store?.broken?.() ? `<section><h2 class="near">読めなかった記録</h2><p>前の記録がこわれていて、開けませんでした。中の文章は読めることがあるので、消さずに残してあります。書き出しておいたファイルがあれば、下の「読み込む」で元に戻せます。</p>
      <div class="row"><button class="btn" data-do="savebroken">中身をファイルに出す</button><button class="btn" data-do="dropbroken">消す</button></div></section>` : ''}
    ${native ? nativeData(n, undoImport) : `<section><h2>バックアップ</h2><p><b>${n ? lastBackup() + '。' : '記録はまだありません。'}</b></p><p>記録はこのブラウザの中だけにあります。週に1回ほど書き出しておくと、機種変更や履歴の削除があっても元に戻せます。</p>
      <div class="row"><button class="btn main" data-do="export" ${n ? '' : 'disabled'}>書き出す</button><button class="btn" data-do="import">読み込む</button></div>
      ${undoImport}</section>
    <section><h2>iPhoneで使うとき</h2><p>Safariでは、しばらく開かないと記録が消えることがあります。画面の下の共有ボタンから「ホーム画面に追加」を選び、そのアイコンから開くと消えにくくなります。</p>
      <p>ホーム画面から開いたものは、Safariとは別の記録として始まることがあります。先にここで「書き出す」を押し、開き直した方で「読み込む」を選ぶと移せます。</p></section>
    <section><h2>別の端末に移すとき</h2>
      <p>書き出したファイルを自分宛てにメールやクラウドで送り、移したい端末で「読み込む」から選びます。読み込んだ会社は上書きされ、ファイルにない会社はそのまま残ります。</p>
      <p>ファイルには、会社名、理由、面接の記録、ESがそのまま入ります。ほかの人に渡さないでください。</p></section>
    <section><h2>記録の扱い</h2><p>${esc(store?.where || '')}</p>
      <p>ページの配信にGitHub PagesまたはCloudflareを使っています。そのとき、IPアドレスなどの接続情報がその会社に届きます。予定の「Googleカレンダーに入れる」を押したときだけ、会社名と予定がGoogleに送られます。</p></section>
    <section><h2>会社の情報について</h2>
      <p>最初から入っている会社は、公開されている会社概要を2026年12月22日に確認し、短くまとめたものです。各社とは関係のない個人が作っています。応募の前に、必ず公式サイトを見てください。</p>
      ${/^https:\/\//.test(CONTACT_URL) ? `<div class="row"><a class="btn" href="${esc(CONTACT_URL)}" target="_blank" rel="noopener">問い合わせ</a></div>` : ''}</section>`}
  </section>`;
}

// ===== iPhone版だけの画面と仕事 =====
// 締切の知らせ。NOTIFY は 0=まだ聞いていない、1=知らせる、2=知らせない
const NOTIFY = 'jikulog-notify', NOTIFY_ASK = 'jikulog-notify-ask', NO_NAME = 'jikulog-notify-noname';
const notices = () => (stamp(NOTIFY) === 1 ? native.plan(allEvents().filter(e => e.date && !e.done).map(e => ({ c: e.c.id, e: e.id, name: label(e.c), title: e.title, date: e.date, time: e.time, due: isDue(e.title), meet: isMeet(e.title) })), !!stamp(NO_NAME)) : []);
// 予定が変わるたびに、全部を入れ直す。続けて変わることが多いので、少し待ってまとめる
let noticeTimer;
function remind(wait = 300) {
  if (!native) return;
  clearTimeout(noticeTimer);
  if (wait) { noticeTimer = setTimeout(remind, wait, 0); return; }
  const was = native.allowed + native.missed;
  if (records) native.remind(notices()).then(() => { if (native.allowed + native.missed !== was && !win && (location.hash === '#data' || unanswered())) render(true); });
}
// 「知らせる」を選んであるのに、iPhoneの許可がまだの状態。機種を変えて、記録だけが移ったときなど
const unanswered = () => stamp(NOTIFY) === 1 && native.allowed === 'prompt';
// 一覧と会社のページの上に、要るときだけ1行で出す
function nativeTip({ name, c, brief }) {
  if (brief || !['board', 'plan'].includes(name)) return '';
  const strip = (text, buttons) => `<div class="tip ask-tip"><span>${text}</span>${buttons}</div>`;
  if (unanswered() || stamp(NOTIFY_ASK) && !stamp(NOTIFY)) return strip(unanswered() ? '通知の許可がまだなので、知らせが届きません' : '締切と面接を、通知で知らせますか', `<button class="link" data-do="notify">知らせる</button><button class="icon" data-do="nonotify" aria-label="知らせない">${ico('x')}</button>`);
  const own = Object.keys(records).some(id => /^[ce]-(?!mihon)/.test(id)); // 自分の記録があるなら、書き出しの案内を先に出す
  return !c && name === 'board' && trialIds().length && !(own && tip()) ? strip('架空の見本が入っています', '<button class="link" data-do="untrial">見本を消す</button>') : '';
}
// 日付のある予定を保存したり、読み込んだりしたあと。知らせるかどうかは、ここで初めて聞く
function dated(date) {
  if (!native || !date || daysLeft(date) < 0 || stamp(NOTIFY) || stamp(NOTIFY_ASK)) return;
  stamp(NOTIFY_ASK, 1); render(true);
}
// 通知を入れてあるのに、知らせが1つもないときの文
const noNotice = () => (withDue().length ? 'いまある予定は、知らせる時刻を過ぎています。' : '日付の入った予定を足すと、知らせが入ります。');
// 見本の記録は、idを mihon で始めてある
const trialIds = () => Object.keys(records).filter(id => /^[ce]-mihon/.test(id));
const TRIAL = 'jikulog-samples'; // 入れたときの見本の中身。あとで直したかどうかを比べる
const trialLink = () => (trialIds().length ? '' : '<button class="link" data-do="trial">見本で試す</button>');
// 見本を消す前に確かめる文。何も直していなければ空。入れたときの中身がなければ（ファイルから移した見本など）、直したとは言い切らない
function trialWarning() {
  let first;
  try { first = mend(JSON.parse(disk.getItem(TRIAL))); } catch { return `見本を${trialIds().length}件消します。書き足した内容があれば、一緒に消えます。`; }
  const n = trialIds().filter(id => JSON.stringify(records[id]) !== JSON.stringify(first[id])).length;
  return n ? `見本のうち${n}件は、入れたあとに直してあります。書いた内容も一緒に消えます。` : '';
}
function nativeData(n, undoImport) {
  const state = stamp(NOTIFY), next = notices()[0]?.schedule.at, stopped = native.allowed === 'denied';
  const set = (name, buttons) => `<div class="set" role="group" aria-label="${name}"><span>${name}</span><span class="seg">${buttons}</span></div>`;
  return `<section><h2>バックアップ</h2><p><b>${n ? lastBackup() + '。' : '記録はまだありません。'}</b></p><p>記録はこのiPhoneの中にあり、アプリを消すと記録も消えます。ときどき書き出して、「ファイル」などに残してください。</p>
      <div class="row"><button class="btn main" data-do="export" ${n ? '' : 'disabled'}>書き出す</button><button class="btn" data-do="import">読み込む</button></div>${undoImport}
      <p>ファイルには、会社名、理由、面接の記録、ESがそのまま入ります。ほかの人に渡さないでください。</p></section>
    <section><h2>締切の知らせ</h2><p>締切は前日の20時と当日の8時、時刻を入れた面接や説明会は前日の20時と2時間前に、通知で知らせます。朝9時より前の締切は、8時の代わりに2時間前に知らせます。</p>
      ${set('通知', pressed('data-do="notify"', state === 1, '知らせる') + pressed('data-do="nonotify"', state !== 1, '知らせない'))}
      ${state === 1 ? set('通知に会社名を', pressed('data-do="shownames"', !stamp(NO_NAME), '出す') + pressed('data-do="hidenames"', !!stamp(NO_NAME), '出さない')) : ''}
      ${state !== 1 ? '' : stopped ? `<p class="err">iPhoneの設定で、通知が止められています。「設定」の「通知」から「ジクログ」を選び、「通知を許可」を入れてください。</p><div class="row"><button class="btn" data-do="settings">設定を開く</button></div>` : unanswered() ? '<p class="err">iPhoneの許可がまだなので、いまは知らせが届きません。</p><div class="row"><button class="btn" data-do="notify">許可を選ぶ</button></div>' : native.missed ? '<p class="err">iPhoneに知らせを入れられませんでした。いまは届かないことがあります。</p><div class="row"><button class="btn" data-do="notify">もう一度入れる</button></div>' : `<p>${next ? `次の知らせは、${dateText(iso(next))} ${next.toTimeString().slice(0, 5)}です。` : noNotice()}</p>`}</section>
    <section><h2>Web版や前のiPhoneから移すとき</h2><p>移す元の「記録と設定」で「書き出す」を押し、ファイルをこのiPhoneに送って「ファイル」に保存します。そのあと、上の「読み込む」で選びます。</p>
      <p>読み込んだ会社は上書きされ、ファイルにない会社はそのまま残ります。</p></section>
    <section><h2>見本</h2>${trialIds().length ? '<p>架空の会社の見本が入っています。自分で入れた記録は残して、見本だけを消せます。</p><div class="row"><button class="btn" data-do="untrial">見本を消す</button></div>' : '<p>架空の会社と予定を入れて、動きを試せます。あとで見本だけを消せます。</p><div class="row"><button class="btn" data-do="trial">見本で試す</button></div>'}</section>
    <section><h2>記録の扱い</h2><p>${esc(store?.where || '')}</p>
      <div class="row"><a class="btn" href="privacy.html">プライバシーポリシー</a><a class="btn" href="support.html">問い合わせ</a></div></section>`;
}
$('file').onchange = async () => {
  const file = $('file').files[0];
  $('file').value = ''; // 同じファイルをもう一度選べるように
  if (!file) return;
  let text, got;
  try { text = await file.text(); } catch { return toast('ファイルを開けませんでした。端末の中に保存してから、もう一度選んでください。'); }
  try { got = readBackup(text, STAGES, REASONS); } catch (e) { return toast(e.message); }
  const n = Object.keys(got).length, over = Object.keys(got).filter(id => records[id]).length;
  if (over && !await sure(`${n}件を読み込みます。そのうち${over}件は、今の記録がファイルの内容で上書きされます。よろしいですか。`, '読み込む')) return;
  if (!await write(() => { store.keepBefore?.(); return store.saveAll(got); })) return;
  undo = null; asking = null;
  if (native && Object.keys(got).some(id => /^[ce]-mihon/.test(id))) disk.removeItem(TRIAL); // 見本もファイルの中身に替わったので、入れたときの控えとは比べられない
  render(true); dated(withDue()[0]?.due);
  toast(`${n}件の記録を読み込みました。`, ...(store.before?.() ? ['元に戻す', swapBefore] : []));
};
async function swapBefore() {
  if (!await write(() => store.swapBefore())) return;
  undo = null; asking = null; render(true);
  toast('前の記録に戻しました。', '取り消す', swapBefore);
}

// ===== 軸の画面 =====
// 理由ごとに「気になる」と「見送り」で何回選ばれたかを数える
function countReasons(list) {
  return REASONS.map(name => ({
    name,
    like: list.filter(c => c.status === 'like' && c.reasons.includes(name)).length,
    pass: list.filter(c => c.status === 'pass' && c.reasons.includes(name)).length,
  }));
}
// 最も多い理由。同数が3つ以上なら、1つには決められない
function topReasons(rows, side) {
  const max = Math.max(...rows.map(r => r[side]));
  const top = rows.filter(r => max > 0 && r[side] === max).map(r => `「${r.name}」`);
  return top.length > 2 ? '' : top.join('と');
}
function axisSentence(rows, n) {
  if (!n) return '理由を残すと、軸が見えてきます';
  const like = topReasons(rows, 'like'), pass = topReasons(rows, 'pass');
  if (like && like === pass) return `${like}が、選ぶ理由にも見送る理由にもなっている`;
  if (like && pass) return `${like}で選び、${pass}で見送っている`;
  if (like) return `${like}で選んでいる`;
  if (pass) return `${pass}で見送っている`;
  const most = rows.filter(r => r.like).sort((a, b) => b.like - a.like).slice(0, 3);
  return most.length ? `いま多い理由は、${most.map(r => r.name).join('、')}` : '見送る理由は、まだ1つに決まっていない';
}
const axisTabs = now => `<div class="seg two-seg">${[['axis', 'わたしの軸'], ['compare', '会社くらべ']].map(([k, t]) => `<a href="#${k}" ${k === now ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</div>`;
let opened = ''; // 棒を押して、会社の名前を出している理由
function viewAxis() {
  const judged = companies().filter(c => (c.status === 'like' || c.status === 'pass') && c.reasons.length);
  const rows = countReasons(judged).sort((a, b) => (b.like + b.pass) - (a.like + a.pass));
  const max = Math.max(1, ...rows.flatMap(r => [r.like, r.pass])), split = rows.some(r => r.pass), never = rows.filter(r => !(r.like + r.pass)).map(r => r.name);
  const words = companies().filter(c => c.why && (c.status === 'like' || c.status === 'pass'));
  if (!judged.length && !words.length) return axisTabs('axis') + empty('heart', 'まだ軸は見えていません', '会社を「気になる」「見送り」に分けて理由を残すと、自分が何で選んでいるかがここにまとまります。', '<div class="row"><a class="btn main" href="#cards">会社をさがす</a></div>');
  const names = (r, status) => judged.filter(c => c.status === status && c.reasons.includes(r.name)).map(c => esc(c.name)).join('、');
  return `<section>${axisTabs('axis')}<div class="answer"><h2>${axisSentence(rows, judged.length)}</h2>
      <p class="sub">理由を付けた${judged.length}社の集計${judged.length < 5 ? '。5社くらいまでは目安です' : ''}</p></div>
    <div class="bars ${split ? 'both' : ''}"><div class="legend">${split ? '<span>見送った</span><span></span><span>気になった</span>' : '<span></span><span>気になった理由</span>'}</div>
    ${rows.filter(r => r.like + r.pass).map(r => `<button class="bar" data-names="${r.name}" aria-expanded="${opened === r.name}">${split ? `<span class="l"><i style="width:${r.pass / max * 80}%"></i><b>${r.pass || ''}</b></span>` : ''}<span class="n">${r.name}</span><span class="r"><i style="width:${r.like / max * 80}%"></i><b>${r.like || ''}</b></span></button>${opened === r.name ? `<p class="names">${r.like ? `<b>気になった</b>${names(r, 'like')}<br>` : ''}${r.pass ? `<b>見送った</b>${names(r, 'pass')}` : ''}</p>` : ''}`).join('')}</div>
    <p class="sub pad never">${never.length ? `まだ選んでいない理由：${never.join('、')}` : ''}${split ? '' : `${never.length ? '<br>' : ''}見送りの理由も付けると、合わない条件が分かります。`}</p>
    <button class="add-row" data-do="copy">${ico('copy')}ESの下書き用にコピー</button>
    ${words.length ? `${band('自分の言葉', words.length)}<ul class="list words">${words.map(c => `<li><p>${esc(c.why)}</p><span class="sub">${esc(c.name)}${c.status === 'like' ? '' : '（見送り）'}</span></li>`).join('')}</ul>` : ''}
  </section>`;
}
function axisText() {
  const judged = companies().filter(c => (c.status === 'like' || c.status === 'pass') && (c.reasons.length || c.why));
  const line = c => `・${c.name}：${[c.reasons.join('、'), c.why].filter(Boolean).join('。')}`;
  const part = s => judged.filter(c => c.status === s).map(line).join('\n') || '・なし';
  const rows = countReasons(judged);
  return `【傾向】${axisSentence(rows, judged.filter(c => c.reasons.length).length)}\n\n【気になった会社と理由】\n${part('like')}\n\n【見送った会社と理由】\n${part('pass')}`;
}

// ===== 会社くらべ =====
// 軸ごとに重みを決め、会社に1〜5点を付けると、点数の順に並ぶ。計算は compare.js
let grading = null; // 点を付けている会社のid
let held = null;    // 点を付け始めたときの並び {ids, low: 必須の軸が低かった会社, fresh: 点がなかった会社}。1つ押すたびに行が動くと、続けて付けられないので止めておく
let weighing = false, rankWas = null; // 重みの欄を開いているか、開いたときの順位（変えると何位動いたかを見せる）
const placesNow = () => Object.fromEntries(ranking().map(x => [x.c.id, x.nth]));
const saveWeights = w => { grading = held = null; return write(() => store.save('w-axis', { kind: 'axis', weights: w })); };
const ranking = () => rankCompanies(companies().filter(c => c.status === 'like' && !isOver(c)), weights(), REASONS).map((x, i) => ({ ...x, nth: i + 1 }));
// 点を付け終えたら並べ直し、動いたときは新しい順位を知らせる
function endGrading() {
  const id = grading, old = held.ids.indexOf(id) + 1;
  grading = held = null; render(true);
  main.querySelector(`[data-open="${CSS.escape(id)}"]`)?.closest('.rank').scrollIntoView({ block: 'nearest' });
  const now = ranking().find(x => x.c.id === id);
  if (now && now.nth !== old) toast(now.s.lack.length ? `${now.c.name}は、必須の軸が低い会社に入りました。` : `${now.c.name}は${now.nth}位になりました。`);
}
function viewCompare() {
  const like = companies().filter(c => c.status === 'like' && !isOver(c));
  if (!like.length) return `<section>${axisTabs('compare')}${empty('star', 'くらべる会社がまだありません', '選考の一覧に会社を入れると、軸ごとに点を付けてくらべられます。', '<div class="row"><a class="btn main" href="#cards">会社をさがす</a></div>')}</section>`;
  const w = weights(), ranked = ranking(), isLow = x => (held ? held.low.has(x.c.id) : x.s.lack.length > 0);
  if (grading) { held ||= { ids: ranked.map(x => x.c.id), low: new Set(ranked.filter(x => x.s.lack.length).map(x => x.c.id)), fresh: new Set(ranked.filter(x => x.s.point === null).map(x => x.c.id)) }; ranked.sort((x, y) => held.ids.indexOf(x.c.id) - held.ids.indexOf(y.c.id)); }
  const used = REASONS.filter(a => weightOf(w, a) > 0).sort((a, b) => weightOf(w, b) - weightOf(w, a)), scored = ranked.filter(x => x.s.point !== null).slice(0, 5);
  const reasons = countReasons(companies()).some(r => r.like + r.pass >= 2);
  const heavy = [3, 2, 0].map(n => [WEIGHTS[n], REASONS.filter(a => weightOf(w, a) === n)]).filter(([, l]) => l.length);
  // 点の高い軸を2つ書く。まだ付けていない軸は、残りの数だけ
  const why = (c, s) => (s.lack.length ? `<b class="err">${s.lack.map(a => `${a}${c.scores[a]}`).join('　')}</b>` : !s.done ? esc(c.field) || stageMark(c.stage || STAGES[0]) : used.filter(a => c.scores[a]).sort((a, b) => c.scores[b] - c.scores[a]).slice(0, 2).map(a => `${a}${c.scores[a]}`).join('　') + (s.done < s.all ? `　あと${s.all - s.done}軸` : ''));
  const item = x => { const { c, s, nth } = x, moved = rankWas && s.point !== null && rankWas[c.id] ? rankWas[c.id] - nth : 0; return `<li class="rank ${grading === c.id ? 'open' : ''} ${isLow(x) ? 'low' : ''}"><button data-open="${esc(c.id)}" aria-expanded="${grading === c.id}">
      <span class="nth">${s.point === null || (isLow(x) && !grading) ? '−' : nth}</span><span class="what"><strong>${esc(label(c))}</strong><span class="sub">${why(c, s)}</span></span>
      ${moved ? `<small class="moved ${moved > 0 ? 'up' : ''}">${moved > 0 ? '↑' : '↓'}${Math.abs(moved)}</small>` : ''}<b class="point">${s.point === null ? '' : `${s.point}<small>点</small>`}</b></button>
      ${grading === c.id ? `<div class="grades">${used.map(a => `<div role="group" aria-label="${a}"><span>${a}${weightOf(w, a) > 1 ? `<small>${WEIGHTS[weightOf(w, a)]}</small>` : ''}</span><span class="five">${[1, 2, 3, 4, 5].map(n => `<button data-score="${a}" data-v="${n}" data-id="${esc(c.id)}" aria-pressed="${c.scores[a] === n}" aria-label="${n}点">${n}</button>`).join('')}</span></div>`).join('')}<p class="sub">${used.length ? '1は合わない、3はふつう、5はとても合う。同じ数字をもう一度押すと消えます。' : 'どの軸も「見ない」になっています。上の「重みを変える」で、見る軸を選んでください。'}</p><a class="link" href="${page(c)}">会社のページを見る</a></div>` : ''}</li>`; };
  // 点を付けている間は、まだ点のない組にいた会社も、その場所のままにする
  const isNew = x => (held ? held.fresh.has(x.c.id) : x.s.point === null);
  const upper = ranked.filter(x => !isLow(x) && !isNew(x)), lower = ranked.filter(isLow), fresh = ranked.filter(isNew);
  return `<section>${axisTabs('compare')}
    <div class="weigh"><p>${heavy.length ? heavy.map(([t, l]) => `<b>${t}</b>${l.join('、')}`).join('　') : 'どの軸も同じ重さで数えています'}</p><button class="link" data-do="weigh" aria-expanded="${weighing}">${weighing ? '閉じる' : '重みを変える'}</button></div>
    ${weighing ? `<div class="weights">${REASONS.map(a => `<div role="group" aria-label="${a}の重み"><span>${a}</span><span class="seg">${WEIGHTS.map((t, i) => pressed(`data-weight="${a}" data-v="${i}"`, weightOf(w, a) === i, t)).join('')}</span></div>`).join('')}
      <p class="sub">「重視」は2倍、「必須」は3倍で数えます。必須の軸が2点以下の会社は、合計が高くても下に分けます。</p>${reasons ? '<button class="link" data-do="suggest">選んだ理由から決める</button>' : ''}</div>` : ''}
    ${upper.length ? `<ul class="list ranks">${upper.map(item).join('')}</ul>` : ''}
    ${lower.length ? `${band('必須の軸が低い会社', lower.length)}<ul class="list ranks">${lower.map(item).join('')}</ul>` : ''}
    ${fresh.length ? `${band('まだ点を付けていない', fresh.length, '<span>押して点を付ける</span>')}<ul class="list ranks">${fresh.map(item).join('')}</ul>` : ''}
    ${scored.length > 1 ? `<div class="matrix-wrap">${band('軸ごとの点数', `上位${scored.length}社`)}<div class="matrix" tabindex="0" role="region" aria-label="軸ごとの点数の表"><table><thead><tr><td></td>${scored.map(({ c }) => `<th scope="col">${esc(label(c))}</th>`).join('')}</tr></thead>
      <tbody>${used.map(a => `<tr><th scope="row">${a}</th>${scored.map(({ c }) => `<td><b class="g${c.scores[a] || 0}">${c.scores[a] || '−'}</b></td>`).join('')}</tr>`).join('')}</tbody></table></div></div>` : ''}
  </section>`;
}

// ===== 描画 =====
// URLの # の後ろで画面を決める。会社ごとの画面は #c-会社のid、面接の前に見る1枚は #p-会社のid（idの - は _ に変えてある）
const VIEWS = { cards: viewCards, board: viewBoard, plan: viewPlan, es: viewSheets, axis: viewAxis, compare: viewCompare, data: viewData };
const TITLES = { board: '選考', plan: '予定', es: 'ES', cards: 'さがす', axis: '軸', compare: '軸', data: '記録と設定' };
const APP = document.title;
const wide = matchMedia('(min-width:1000px)'); // 一覧と会社のページを左右に並べる幅
wide.onchange = () => render(true);
function route() {
  // 画面が決まっていなければ、選考中の会社がある人には選考を、まだの人にはカードを開く
  if (!VIEWS[location.hash.slice(1)] && !onCompany(location.hash)) {
    location.replace(native || companies().some(c => c.status === 'like' && !isOver(c)) ? '#board' : '#cards');
    here = location.hash;
  }
  const name = location.hash.slice(1);
  if (VIEWS[name]) return { name };
  return { name: 'board', c: find(name.slice(2).replace('_', '-')), brief: name[0] === 'p' };
}
// 今日と明日の予定、過ぎたのに済みになっていない予定の数を、下のタブに付ける。
// 選考と予定の画面では一覧の先頭に出ているので、帯は「さがす」にだけ出す
function notice(name) {
  const near = agenda().filter(e => !e.done && daysLeft(e.date) <= 1);
  near.sort((x, y) => isLate(x) - isLate(y) || (isLate(x) ? order(y).localeCompare(order(x)) : 0)); // これからのものを先に。過ぎたものは新しい順
  navigator.setAppBadge?.(near.length).catch(() => {}); // ホーム画面のアイコンに件数を出す（対応している端末だけ）
  $('due').textContent = near.length || '';
  if (store?.broken?.()) return `<a class="notice" href="#data">${ico('bell')}<span>前の記録を読めませんでした</span><small>くわしく</small></a>`;
  if (store?.blocked) return `<a class="notice" href="#data">${ico('bell')}<span>${esc(store.where)}</span></a>`;
  const e = name === 'cards' && near[0];
  return e ? `<a class="notice" href="#board">${ico('bell')}<span>${leftText(e)}${e.time ? ' ' + e.time : ''}　${esc(e.c.name)} ${esc(e.title)}</span>${near.length > 1 ? `<small>ほか${near.length - 1}件</small>` : ''}</a>` : name === 'board' ? tip() : '';
}
// 右下の「＋」は、いまの画面で足すものに変わる
const ADDS = { plan: ['予定', () => openEvent('', '', day)], es: ['ES', () => openSheet('')] };
const adding = name => ADDS[name] || ['会社', () => openEdit(null)];
// 上の帯。会社のページでは、来た画面へ戻る矢印になる
function drawHead({ name, c, brief: isBrief }) {
  const back = $('back'), from = isBrief && briefFrom ? briefFrom : isBrief && c ? page(c) : listFrom || '#board', d = new Date();
  back.hidden = !c;
  back.href = c ? from : '#board';
  back.innerHTML = ico('back') + esc(TITLES[from.slice(1)] || (c ? c.name : ''));
  $('title').textContent = c ? c.name : TITLES[name];
  document.title = `${c ? c.name : TITLES[name]}｜${APP}`;
  $('today').textContent = c || !['board', 'plan'].includes(name) ? '' : `${d.getMonth() + 1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）`;
  $('find').hidden = !!c || name !== 'board' || boardView !== 'list' && !word || companies().filter(x => x.status === 'like').length < 5 && !word;
  $('find').setAttribute('aria-expanded', !!(finding || word));
  $('add').hidden = false;
  $('add').classList.toggle('dock', !c && ['board', 'plan', 'es'].includes(name)); // スマホで出すのは、足すことが主な3つの画面だけ
  $('add').lastElementChild.textContent = adding(c ? '' : name)[0];
  $('add').setAttribute('aria-label', `${adding(c ? '' : name)[0]}を追加`);
}
// 描き直すとボタンは作り直され、焦点が消える。同じボタンを探せるように、目印（data- の値など）を控えておく
function markOf(el) {
  if (!el || el === main || !main.contains(el)) return '';
  if (el.id) return '#' + el.id;
  return el.tagName + [...el.attributes].filter(a => /^data-|^href$/.test(a.name)).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
}
const focusOn = mark => { if (mark) (main.querySelector(mark) || main).focus({ preventScroll: true }); };
// iPhoneは日本語を文節で折れないので、大きい文と短い案内だけ、折ってよい所に印（wbr）を入れる
const words = window.Intl?.Segmenter && new Intl.Segmenter('ja', { granularity: 'word' });
function phrase(el) {
  if (!words) return;
  for (const node of [...el.childNodes]) if (node.nodeType === 3 && node.data.trim()) {
    const out = [];
    let prev = '';
    for (const { segment: s } of words.segment(node.data)) {
      if (out.length && (/^[ぁ-んー、。！？」）』・～\s]+$/.test(s) || /[「（『\s\d]$/.test(prev) || /^[一-龠]$/.test(prev))) out[out.length - 1] += s; else out.push(s);
      prev = s;
    }
    node.replaceWith(...out.flatMap((t, i) => (i ? [document.createElement('wbr'), t] : [t])));
  }
  el.classList.add('phrased');
}
let drawn = '', shown = ''; // shown は、描いたときの日付と過ぎた予定の数
const clockMark = () => iso(new Date()) + agenda().filter(isLate).length;
function render(force) {
  if (!records || dragging) return;
  // 理由を書いている最中に描き直すと入力が消えるので、同じ会社なら触らない
  const now = route(), { name, c } = now;
  const key = name === 'cards' && asking ? 'ask:' + asking + (find(asking)?.status || '') : '';
  if (!force && key && key === drawn) return;
  drawn = key; shown = clockMark();
  const mark = markOf(document.activeElement), put = {};
  const open = new Set([...main.querySelectorAll('details[open]>summary')].map(s => s.firstChild.data));
  for (const s of ['.kanban', '.filter', '.pane']) put[s] = main.querySelector(s);
  for (const s in put) put[s] = put[s] && [put[s].scrollLeft, put[s].scrollTop];
  const alone = c || name === 'cards' && asking, seen = notice(alone ? '' : name); // タブの件数は、帯を出さないときも数え直す
  const news = (native && !store?.broken?.() ? nativeTip(now) : '') || (alone ? '' : seen);
  const self = () => (now.brief ? viewBrief(c) : viewCompany(c));
  // 段階ごとの表は6列あるので、会社のページと並べない
  const split = wide.matches && name === 'board' && boardView === 'list' && companies().some(x => x.status === 'like');
  main.innerHTML = split ? `<div class="split"><div class="pane">${news}${viewBoard()}</div><div class="beside">${c ? self() : calendar()}</div></div>` : news + (c ? self() : VIEWS[name]());
  main.className = split ? 'halves' : 'v-' + name;
  drawHead(now);
  for (const s in put) { const el = put[s] && main.querySelector(s); if (el) [el.scrollLeft, el.scrollTop] = put[s]; }
  main.querySelectorAll('details').forEach(d => { if (open.has(d.firstElementChild.firstChild.data)) d.open = true; });
  main.querySelectorAll('.empty h2,.empty p,.answer h2,.ask h2,.hintbox,.calm,.brief .lead,.es strong,.ask-q').forEach(phrase);
  focusOn(mark);
  document.querySelectorAll('nav a').forEach(a => {
    if (a.hash === '#' + (name === 'compare' ? 'axis' : name)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const card = $('card');
  if (card) enableSwipe(card);
}
// 画面が変わったことを、短い動きで伝える。奥へ進むと右から、戻ると左から、横の移動は薄く出す
const calmMotion = matchMedia('(prefers-reduced-motion:reduce)');
function enter(dx) {
  if (calmMotion.matches) return;
  (main.querySelector('.beside') || main).animate([{ opacity: 0, translate: `${dx}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 180, easing: 'cubic-bezier(.2,.7,.3,1)' });
}
// 短い知らせ。後ろに「ボタンの文字、押したときの動き」を組で渡すと、ボタンが付く。
// 窓が開いている間は、下の知らせが窓の後ろに隠れるので、窓の中に出す
let toastTimer;
function toast(text, ...acts) {
  const place = win ? win.box.querySelector('[role=alert]') : $('toast');
  const say = document.createElement('span'); say.textContent = text;
  place.replaceChildren(...(text ? [say] : [])); // 文がなければ空にする。空の箱は見えなくなる
  for (let i = 0; i < acts.length; i += 2) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'link'; b.textContent = acts[i];
    b.onclick = () => { place.textContent = ''; acts[i + 1](); };
    place.append(b);
  }
  if (win) return;
  place.classList.toggle('two', acts.length > 2); // ボタンが2つのときは、文の下に並べる
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { place.textContent = ''; }, acts.length ? 8000 : 4000);
}

// 削除のあとの「元に戻す」。消した中身はこのボタンの中にしかないので、保存に失敗したら（false）、もう一度押せるように出し直す
function offerUndo(text, job) {
  toast(text, '元に戻す', async () => { if (await job() === false) offerUndo(store.failed, job); });
}

// ===== スワイプ =====
function enableSwipe(card) {
  let startX = 0, dx = 0, pid = null;
  const LIMIT = 90; // これより短い動きは触れただけとみなして元に戻す
  card.addEventListener('pointerdown', e => {
    if (e.target.closest('a') || !e.isPrimary) return;
    startX = e.clientX; dx = 0; pid = e.pointerId; dragging = true;
    card.setPointerCapture(pid); card.style.transition = 'none';
  });
  card.addEventListener('pointermove', e => {
    if (e.pointerId !== pid) return;
    dx = e.clientX - startX;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 28}deg)`;
    card.style.setProperty('--yes', Math.max(0, Math.min(1, dx / LIMIT)));
    card.style.setProperty('--no', Math.max(0, Math.min(1, -dx / LIMIT)));
  });
  const end = e => {
    if (e.pointerId !== pid) return;
    pid = null; dragging = false; card.style.transition = '';
    if (e.type === 'pointerup' && Math.abs(dx) >= LIMIT) return decide(dx > 0 ? 'like' : 'pass');
    card.style.transform = ''; card.style.setProperty('--yes', 0); card.style.setProperty('--no', 0);
    render(); // 動かしている間に届いた変更を反映する
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
}

// ===== 入力の窓 =====
// 書いた文字は、打つたびに端末へ控える。×で閉じても、読み直しても、次に開いたとき続きから書ける。保存すると控えは消える
const DRAFTS = 'jikulog-draft';
let win = null; // 開いている窓 {box, key: 控えの名前, first: 開いたときの中身, was: 書き始めたときの記録, now: 今の記録, opener: 開いたボタン}
const inputs = box => [...box.querySelectorAll('input,textarea,select')];
const written = box => Object.fromEntries(inputs(box).map(f => [f.id, f.value]));
const fill = (box, values) => inputs(box).forEach(f => { f.value = values[f.id] ?? ''; });
function drafts() { try { return JSON.parse(disk.getItem(DRAFTS)) || {}; } catch { return {}; } }
function setDraft(key, draft) {
  const all = drafts();
  if (!draft && !all[key]) return true;
  if (draft) all[key] = draft; else delete all[key];
  try { disk.setItem(DRAFTS, JSON.stringify(all)); return true; } catch { return false; }
}
// 開いている窓の中身を控える。開いたときのままなら控えは要らない。控えられなければ false
function keepDraft() {
  if (!win) return true;
  clearTimeout(win.timer);
  const values = written(win.box), same = JSON.stringify(values) === win.first;
  return setDraft(win.key, same ? null : { values, was: win.was, at: Date.now() });
}
// 欄の値に合わせて、選ぶボタンの色や、窓の中の案内を直す
function syncWin(box) {
  box.querySelectorAll('.pick').forEach(p => p.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === $(p.dataset.for).value)));
  if (box.id === 'edit') { $('f-when').hidden = !$('f-kind').value; showClash(box, $('f-date').value, $('f-time').value); }
  if (box.id === 'event') showClash(box, $('v-date').value, $('v-time').value);
  if (box.id === 'sheet') showSheet();
}
// 同じ日の予定を見せる。1時間以内に重なるときだけ、はっきり知らせる
function showClash(box, date, time) {
  const same = date ? agenda().filter(e => e.date === date && !e.done && !(box.id === 'event' && e.c.id === target?.id && e.id === target?.item)) : [];
  const min = t => t.slice(0, 2) * 60 + +t.slice(3), hit = same.some(e => time && e.time && Math.abs(min(e.time) - min(time)) < 60);
  box.querySelector('.clash').innerHTML = same.length ? `<p class="${hit ? 'err' : 'sub'}">${hit ? '時刻が重なっています。' : ''}この日の予定：${same.map(e => esc(`${label(e.c)} ${e.time ? e.time + ' ' : ''}${e.title}`)).join('、')}</p>` : '';
  if (hit) box.querySelector('.clash').scrollIntoView({ block: 'nearest' }); // 低い画面では、下の「保存」に隠れる
}
// name は窓のid、args は開く関数に渡した値。同じ所をもう一度開くと、書きかけが戻る
function openWin(name, args, values, now = '') {
  const box = $(name), key = [name, ...args].join('|'), kept = drafts()[key];
  fill(box, values);
  win = { box, key, now, was: kept ? kept.was : now, first: JSON.stringify(written(box)), opener: markOf(document.activeElement) };
  if (kept) fill(box, kept.values);
  box.querySelector('.kept').hidden = !kept;
  syncWin(box);
  toast('');
  box.showModal();
  fitWin();
}
// done は、保存か削除が済んで書きかけが要らなくなったとき
function closeWin(done) {
  const { box, key, opener } = win;
  if (done) setDraft(key, null);
  else if (!keepDraft()) {
    if (!confirm('書きかけを端末に残せませんでした。捨てて閉じますか。')) return;
    setDraft(key, null);
  }
  win = null; box.close(); focusOn(opener);
  if (!drafts()[key]) return;
  toast('書きかけを残しました。次に開くと戻ります。');
  disk.flush?.(DRAFTS).catch(() => toast('書きかけを端末に保存できませんでした。アプリを閉じるまでは残っています。'));
}
// 保存できたら閉じる。できなければ、書いたものを残したまま開いておく
async function closeAfter(job) {
  const mine = win;
  if (!store.remote) { // 書き終わりを待つ間の二度押しで、同じものが2つ入らないように busy を付ける
    if (mine) mine.busy = true;
    const ok = await job;
    if (mine) mine.busy = false;
    if (!ok) return false;
    if (win !== mine || !mine) { if (mine) setDraft(mine.key, null); return true; } // 待つ間に、通知などで窓が閉じていた
  }
  const { key, was } = win, draft = { values: written(win.box), was, at: Date.now() };
  closeWin(true);
  if (store.remote) job.then(ok => { if (!ok) setDraft(key, draft); }); // 返事を待たずに閉じたので、失敗と分かったら書きかけに戻す
  return true;
}
for (const box of document.querySelectorAll('dialog')) {
  // 閉じる動きの間（0.2秒）は、まだ窓が見えている。二度押しなどが届いても、何も起こさない
  for (const type of ['click', 'input', 'change', 'submit']) box.addEventListener(type, e => { if (win?.box !== box || win.busy) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  box.querySelector('.x').onclick = () => closeWin();
  box.addEventListener('cancel', e => { e.preventDefault(); closeWin(); }); // Escや、Androidの「戻る」
  // Escを続けて押すと、上の確認を通らずに閉じるブラウザがある。閉じた直後に同じ窓を開き直したとき（複製）は、もう開いているので何もしない
  box.addEventListener('close', () => { if (win?.box === box && !box.open) keepDraft() ? closeWin() : box.showModal(); });
  box.addEventListener('input', e => {
    clearTimeout(win.timer); win.timer = setTimeout(keepDraft, 400);
    const max = e.target.maxLength; // 長い文を貼ると、黙って切れてしまうので知らせる
    syncWin(box);
    toast(max > 0 && e.target.value.length >= max ? `この欄は${max}字までです。続きは入りません。` : '');
  });
  box.addEventListener('click', e => { // 選ぶボタン。「次の予定」だけは、もう一度押すと選ばなかったことになる
    const b = e.target.closest('.pick button');
    if (!b) return;
    const field = $(b.parentNode.dataset.for);
    field.value = field.id === 'f-kind' && field.value === b.dataset.v ? '' : b.dataset.v;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  box.querySelector('.kept button').onclick = () => {
    fill(box, JSON.parse(win.first)); win.was = win.now;
    setDraft(win.key, null); syncWin(box);
    box.querySelector('.kept').hidden = true;
  };
}
// 長い文を書く窓は、キーボードを除いた残りの高さに合わせる。狭いときは、設問と回答だけにする
const view = window.visualViewport;
function fitWin() {
  if (!win || !view || view.scale > 1.01 || !(native || win.box.classList.contains('write'))) return;
  native?.fit(win.box);
  const { style, classList } = win.box;
  style.setProperty('--vh', view.height + 'px'); style.setProperty('--vt', view.offsetTop + 'px');
  classList.toggle('tight', view.height < 480 && document.activeElement.classList.contains('paper'));
}
view?.addEventListener('resize', fitWin);
view?.addEventListener('scroll', fitWin);
document.addEventListener('focusin', fitWin);
// 書きかけのまま閉じていたら、開いたときに知らせる
function offerDraft() {
  const [key, { at } = {}] = Object.entries(drafts()).sort((x, y) => y[1].at - x[1].at)[0] || [];
  if (!key || Date.now() - at > 3 * 86400000) return;
  const [name, ...args] = key.split('|'), open = { edit: openEdit, bulk: openBulk, event: openEvent, memo: openMemo, sheet: openSheet }[name];
  if (/^[sc]-/.test(args[0]) && !find(args[0])) return;
  toast('書きかけがあります。', '続きを書く', () => open(...args));
}


// ===== 会社の追加と編集 =====
const FIELDS = ['name', 'field', 'biz', 'place', 'url', 'mypage', 'note'];
function openEdit(id, date = '') { // date は、予定の画面で日を選んでから来たとき
  if (!records) return;
  editing = id || null;
  const c = id ? find(id) : {};
  $('edit-title').textContent = id ? '会社の情報' : '会社を追加';
  $('f-del').hidden = !id;
  $('edit').querySelectorAll('.fresh').forEach(x => { x.hidden = !!id; });
  $('f-more').open = !!id;
  openWin('edit', [id || ''], { ...Object.fromEntries(FIELDS.map(f => ['f-' + f, c[f]])), ...(id ? {} : { 'f-stage': STAGES[0], 'f-date': date }) });
}
const openBulk = () => openWin('bulk', [], { 'b-to': 'deck' });
$('f-bulk').onclick = () => { closeWin(); openBulk(); };
const newId = () => 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const v = Object.fromEntries(FIELDS.map(f => [f, $('f-' + f).value.trim()])), old = editing && find(editing);
  if (!v.name) { toast('会社名を入れてください。'); return $('f-name').focus(); }
  for (const [f, label] of [['url', '採用ページ'], ['mypage', 'マイページ']]) {
    const url = fixUrl(v[f]);
    if (url === null && v[f] !== old?.[f]) { $('f-more').open = true; toast(`${label}のURLを確かめてください。`); return $('f-' + f).focus(); }
    v[f] = url ?? v[f];
  }
  if (old) { // 変えた欄だけを保存する。書いている間に別の画面で直した欄を、古い中身に戻さないように
    const first = JSON.parse(win.first);
    return closeAfter(save(editing, Object.fromEntries(FIELDS.filter(f => $('f-' + f).value !== first['f-' + f]).map(f => [f, v[f]]))));
  }
  const later = e.submitter?.id === 'f-deck', title = $('f-kind').value, date = $('f-date').value, time = $('f-time').value;
  const trouble = !later && title && whenTrouble($('f-date'), $('f-time'));
  if (trouble) return toast(trouble);
  const twin = companies().find(c => norm(c.name) === norm(v.name));
  if (twin && win.asked !== v.name) {
    win.asked = v.name;
    return toast('同じ名前の会社があります。別に足すなら、もう一度同じボタンを押してください。', 'その会社を開く', () => { closeWin(true); location.hash = page(twin); });
  }
  const id = newId(), base = { ...v, at: Date.now(), reasons: [] };
  const rec = later ? { ...base, status: 'deck' } : { ...base, status: 'like', stage: $('f-stage').value || STAGES[0], hist: [], events: title ? [{ id: shortId(), date, time, title, done: false }] : [] };
  if (!await closeAfter(save(id, rec))) return;
  asking = null;
  if (!later && title) dated(date);
  if (later) { location.hash = 'cards'; render(true); return toast(`「${v.name}」を「さがす」に入れました。`); }
  location.hash = page({ id });
});
$('bulk-form').addEventListener('submit', async e => {
  e.preventDefault();
  // すでにある会社と、貼り付けた中での重複は除く
  const have = new Set(companies().map(c => norm(c.name)));
  const names = $('b-names').value.split('\n').map(s => s.trim().slice(0, 80)).filter(s => s && !have.has(norm(s)) && have.add(norm(s)));
  if (!names.length) return toast('新しく追加する会社はありませんでした。');
  const some = names.slice(0, 100), rest = names.slice(100), at = Date.now(), like = $('b-to').value === 'like';
  const as = like ? { status: 'like', stage: STAGES[0], hist: [STAGES[0]] } : { status: 'deck' }, to = like ? '選考の一覧' : '「さがす」';
  const job = write(() => store.saveAll(Object.fromEntries(some.map((name, i) => [newId(), { name, ...as, at: at - i, reasons: [] }]))));
  if (rest.length) { // 一度に入れるのは100社まで。残りは欄に残して、続けて入れられるようにする
    if (!store.remote && !await job) return;
    $('b-names').value = rest.join('\n'); keepDraft();
    return toast(`100社を${to}に入れました。残りの${rest.length}社は、もう一度「追加」を押すと入ります。`);
  }
  if (!await closeAfter(job)) return;
  location.hash = like ? 'board' : 'cards';
  toast(`${some.length}社を${to}に入れました。`);
});
$('add').onclick = () => { if (records) adding(onCompany(location.hash) ? '' : location.hash.slice(1))[1](); };
$('find').onclick = () => {
  finding = !(finding || word);
  if (!finding) word = '';
  render(true);
  if (finding) { scrollTo(0, 0); $('co-find').focus(); }
};
$('f-del').onclick = async () => {
  const id = editing, c = find(id), before = records[id] || null;
  const more = [c.events.length && `予定${c.events.length}件`, c.notes.length && `面接記録${c.notes.length}件`].filter(Boolean).join('と');
  if (more && !await sure(`「${c.name}」を削除します。${more}も消えます。`, '削除')) return;
  // 最初から入っている会社は「消した」という印を残さないと、次に開いたとき戻ってしまう
  if (!await closeAfter(given(c) ? save(id, { status: 'gone' }) : putBack(id, null))) return;
  undo = { id, before };
  if (onCompany(location.hash)) location.hash = 'board'; else render(true);
  offerUndo(`「${c.name}」を削除しました。`, () => { undo = null; return putBack(id, before); });
};

// ===== 予定、面接の記録、ESの編集 =====
const shortId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
let target = null; // 編集中のもの {id: 会社かESのid, item: 予定か記録のid}
// 一覧の中の1件を差し替える。なければ足す
const put = (list, item) => (list.some(x => x.id === item.id) ? list.map(x => (x.id === item.id ? item : x)) : [...list, item]);
// 会社の中の予定か面接記録（list は events か notes）
const itemOf = (list, id = target.id, item = target.item) => find(id)?.[list].find(x => x.id === item);
const saveItem = (list, id, item) => { refresh(); return save(id, { [list]: put(find(id)?.[list] || [], item) }); };
async function dropItem(list, name) {
  refresh();
  const { id, item } = target, old = itemOf(list);
  if (!await closeAfter(save(id, { [list]: (find(id)?.[list] || []).filter(x => x.id !== item) }))) return;
  if (old) offerUndo(`${name}を削除しました。`, async () => await saveItem(list, id, old) || (find(id) ? false : null)); // 会社ごと消えていたら、戻す先がない
}
// 年だけなど途中まで入れた日付は、空と同じ値で届く。黙って日付なしで保存しないように、別に調べる
function dateTrouble(el, old) {
  if (el.validity.badInput) return '日付が途中です。年月日をそろえるか、空にしてください。';
  const ahead = parseInt(el.value) - new Date().getFullYear();
  return el.value && el.value !== old && (ahead < -1 || ahead > 3) ? '日付の年を確かめてください。' : '';
}
// 日付と時刻の組。会社の追加と、予定の窓で使う
const whenTrouble = (date, time, old) => dateTrouble(date, old) || (time.validity.badInput ? '時刻が途中です。' : time.value && !date.value ? '時刻を入れるなら、日付も入れてください。' : '');

// 会社が決まっていないとき（予定の画面から足すとき）は、窓の中で会社を選ぶ
function openEvent(id, item, date = '') {
  const going = companies().filter(c => c.status === 'like' && !isOver(c));
  if (!id && !going.length) { openEdit(null, date); return toast('先に会社を入れてください。次の予定も一緒に入れられます。'); }
  target = { id, item };
  const e = itemOf('events') || { date };
  $('event-title').textContent = id ? find(id).name : '予定を追加';
  $('v-who').hidden = !!id;
  $('v-co').innerHTML = '<option value="">選んでください</option>' + going.map(c => `<option value="${esc(c.id)}">${esc(label(c))}</option>`).join('');
  $('v-del').hidden = !item;
  $('v-google').hidden = !item || !e.date;
  if (item && e.date) $('v-google').href = googleCalendarUrl({ name: label(find(id)), next: e.title, due: e.date, time: e.time });
  if (native) $('v-title').autofocus = !item; // 入っている予定を見るだけのときは、キーボードで下のボタンを隠さない
  openWin('event', [id, item], { 'v-co': going.length === 1 ? going[0].id : '', 'v-title': e.title, 'v-date': e.date, 'v-time': e.time });
  if (date) { $('v-date').value = date; syncWin($('event')); } // 書きかけが戻っても、日付はいま押した日にする
  if (!id && going.length > 1) $('v-co').focus();
}
$('event-form').addEventListener('submit', async e => {
  e.preventDefault();
  const id = target.id || $('v-co').value, title = $('v-title').value.trim(), date = $('v-date').value, time = $('v-time').value, old = itemOf('events');
  const trouble = !id ? '会社を選んでください。' : !title ? '内容を入れてください。' : whenTrouble($('v-date'), $('v-time'), old?.date);
  if (trouble) return toast(trouble);
  const added = !target.id;
  if (!await closeAfter(saveItem('events', id, { id: target.item || shortId(), date, time, title, done: old ? old.done : false }))) return;
  dated(date);
  if (added) toast(`${find(id)?.name || ''}の${title}を入れました。`);
});
// iPhone版では、Googleの代わりに、iPhoneのカレンダーの追加画面を開く。保存する前でも、いま欄にある日時で入れる
if (native) $('v-google').onclick = async () => {
  const trouble = !$('v-date').value ? '日付を入れてください。' : whenTrouble($('v-date'), $('v-time'));
  if (trouble) return toast(trouble);
  const c = { id: `${target.id}-${target.item}`, name: label(find(target.id)), next: $('v-title').value.trim(), due: $('v-date').value, time: $('v-time').value };
  const got = await native.addCalendar(c, eventTitle(c));
  if (got === 'saved') toast('カレンダーに入れました。');
  if (got === 'denied') toast('カレンダーへの追加が許可されていません。iPhoneの「設定」から「ジクログ」を選んで許可してください。');
  if (got === 'failed') give('jikulog-yotei.ics', '', makeCalendar([c])); // 追加画面を開けないときは、予定のファイルを渡す
};
$('v-del').onclick = () => dropItem('events', '予定');

const TEMPLATE = '【聞かれたこと】\n・\n\n【答えたこと】\n・\n\n【相手の反応・会社の雰囲気】\n・\n\n【次に直すこと】\n・';
// 書いている間に、別の画面で同じものが直されたか。直されていたら、上書きせず別の1件として残す
const changed = now => !!win.was && !!now && JSON.stringify(now) !== win.was;
const BOTH = '別の画面でも直されていたので、両方残しました。';
// from は、済みにした予定から記録を書くときの {title, date}
function openMemo(id, item, from) {
  target = { id, item };
  const old = itemOf('notes'), n = old || { date: iso(new Date()), text: TEMPLATE, ...from };
  $('memo-title').textContent = find(id).name;
  $('m-del').hidden = !item;
  openWin('memo', [id, item], { 'm-title': n.title, 'm-date': n.date, 'm-text': n.text }, old && JSON.stringify(old));
  if (old) $('memo-title').focus();
}
$('memo-form').addEventListener('submit', async e => {
  e.preventDefault();
  refresh();
  const old = itemOf('notes'), trouble = dateTrouble($('m-date'), old?.date), both = changed(old);
  if (trouble) return toast(trouble);
  const note = { id: both || !target.item ? shortId() : target.item, title: $('m-title').value.trim(), date: $('m-date').value, text: $('m-text').value.trim() };
  if (await closeAfter(saveItem('notes', target.id, note)) && both) toast(BOTH);
});
$('m-del').onclick = () => dropItem('notes', '記録');

// company は会社のページから書くとき、from は複製するときの元。提出した文は、読むだけで開く
const reading = () => !!$('e-sent').value;
function openSheet(id, company = '', from = '') {
  const s = id ? { ...records[id] } : { limit: 0, ...records[from], company, sent: '' };
  target = { id };
  $('e-company').innerHTML = '<option value="">共通</option>' + companies().filter(c => c.status === 'like' || c.id === s.company).map(c => `<option value="${esc(c.id)}">${esc(label(c))}</option>`).join('');
  $('e-type').innerHTML = TYPES.map(t => `<option>${t}</option>`).join('');
  $('e-del').hidden = !id;
  openWin('sheet', [id, company, from], { 'e-q': s.q, 'e-a': s.a, 'e-limit': s.limit || '', 'e-company': s.company, 'e-type': typeOf(s), 'e-sent': s.sent }, id && JSON.stringify(records[id]));
  if (id) $('sheet-title').focus(); // 直すときは読むのが先。いきなりキーボードを出さない
}
// 文字数と、提出の印。提出した文を直して話が食い違わないように、書き直しは複製から始める
function showSheet() {
  const n = count($('e-a').value), max = Number($('e-limit').value) || 0;
  $('e-count').innerHTML = `<span><b>${n}</b>${max ? ` / ${max}` : ''}字</span>${max ? `<span>${n > max ? `${n - max}字オーバー` : `残り${max - n}字`}</span><i style="width:${Math.min(100, n / max * 100)}%"></i>` : ''}`;
  $('e-count').classList.toggle('err', max > 0 && n > max);
  $('sheet').classList.toggle('reading', reading());
  $('sheet-title').textContent = reading() ? sentText({ sent: $('e-sent').value }) : target.id ? 'ESを直す' : 'ESを書く';
  for (const f of ['e-q', 'e-a', 'e-limit']) $(f).readOnly = reading();
  for (const f of ['e-company', 'e-type']) $(f).disabled = reading();
  $('e-mark').textContent = reading() ? '提出の印を外す' : '提出した文として残す';
}
// 型は設問の文から選んでおく。自分で選んだあとは変えない
$('e-type').onchange = () => { win.typed = true; };
$('e-q').oninput = () => { if (!target.id && !win.typed) $('e-type').value = guessType($('e-q').value); };
$('e-mark').onclick = () => {
  if (reading()) { $('e-sent').value = ''; return $('e-sent').dispatchEvent(new Event('input', { bubbles: true })); }
  $('e-sent').value = iso(new Date());
  $('sheet-form').requestSubmit();
};
$('e-again').onclick = () => { const { id } = target; closeWin(); openSheet('', '', id); };
$('sheet-form').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('e-q').value.trim(), text = $('e-a').value.trim(), sent = $('e-sent').value, type = $('e-type').value;
  if (!q && !text) { $('e-sent').value = ''; return toast('設問か回答を入れてください。'); }
  const limit = Math.min(5000, Math.max(0, Math.floor(Number($('e-limit').value) || 0)));
  refresh();
  const was = JSON.parse(win.first)['e-sent'], both = changed(records[target.id]), id = both || !target.id ? 'e-' + shortId() : target.id;
  const rec = { kind: 'es', q, a: text, limit, company: $('e-company').value, at: Date.now(), ...(type && { type }), ...(sent && { sent }) };
  if (!await closeAfter(putBack(id, rec))) { $('e-sent').value = was; syncWin($('sheet')); return; } // 保存できなければ、印も元のまま
  if (both) toast(BOTH); else if (sent && !was) toast('提出した文として残しました。');
});
$('e-del').onclick = async () => {
  const { id } = target, before = records[id];
  if (await closeAfter(putBack(id, null)) && before) offerUndo('回答を削除しました。', () => putBack(id, before));
};

// ===== 操作の受け口 =====
const actions = {
  like: () => decide('like'),
  pass: () => decide('pass'),
  later: () => { undo = null; save(deck()[0].id, { later: Date.now() }); },
  samples: () => { samples = true; render(true); },
  tune: () => { tuning = !tuning; render(true); },
  weigh: () => { weighing = !weighing; rankWas = weighing ? placesNow() : null; grading = held = null; render(true); },
  suggest: async () => { if (await saveWeights(suggestWeights(countReasons(companies()), weights()))) toast('理由に多く挙げた軸を「重視」にしました。'); },
  undo: () => { const u = undo; if (!u) return; undo = null; asking = null; putBack(u.id, u.before).then(ok => { if (!ok) undo = u; render(true); }); },
  next: async () => {
    // iPhoneでは、ボタンを押しても入力欄から焦点が外れない。打った直後の分も、ここで保存する
    const job = saveWhy();
    if (!store.remote && await job === false) return;
    asking = null; if (askFrom) location.hash = askFrom; else { render(true); scrollTo(0, 0); }
  },
  add: () => openEdit(null),
  bulk: openBulk,
  unsearch: () => { word = query = type = ''; finding = false; render(true); },
  before: async () => { if (await sure('ファイルを読み込む前の記録に戻します。そのあとに書いたものは消えます。よろしいですか。', '戻す')) swapBefore(); },
  savebroken: () => give('jikulog-yomenakatta.txt', 'text/plain;charset=utf-8', store.broken()),
  dropbroken: async () => { if (await sure('読めなかった記録を消しますか。元には戻せません。', '消す')) { store.dropBroken(); render(true); } },
  calendar: async () => { if (await give('jikulog-shimekiri.ics', 'text/calendar;charset=utf-8', makeCalendar(withDue()))) toast(native ? '予定のファイルを渡しました。' : '保存したファイルを開くと、カレンダーに入ります。'); },
  import: () => $('file').click(),
  export: async () => {
    const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('');
    if (!await give(`jikulog-${day}.json`, 'application/json', makeBackup(records))) return;
    stamp(BACKUP_AT, Date.now());
    render(true);
    toast('記録をファイルに書き出しました。');
  },
  copy: () => copyText(axisText()),
  // ここから下のボタンは、iPhone版だけにある
  notify: async () => {
    const ok = await native.allow();
    stamp(NOTIFY, 1); remind(0); render(true);
    if (ok) toast(withDue().length && !notices().length ? noNotice() + '次に入れた予定から知らせます。' : '締切と面接の前に知らせます。'); else toast('通知が止められています。iPhoneの「設定」の「通知」から「ジクログ」を選び、許可してください。', '設定を開く', native.openSettings);
  },
  nonotify: () => { stamp(NOTIFY, 2); remind(0); render(true); if (location.hash !== '#data') toast('知らせません。「記録と設定」で、いつでも変えられます。'); },
  hidenames: () => { stamp(NO_NAME, 1); remind(0); render(true); },
  shownames: () => { stamp(NO_NAME, 0); remind(0); render(true); },
  settings: () => native.openSettings(),
  trial: async () => {
    const some = native.samples(iso(new Date()));
    if (!await write(() => store.saveAll(some))) return;
    disk.setItem(TRIAL, JSON.stringify(some));
    location.hash = 'board'; render(true); scrollTo(0, 0);
  },
  untrial: async () => {
    const ids = trialIds(), warning = trialWarning();
    if (warning && !await sure(warning, '消す')) return;
    const before = Object.fromEntries(ids.map(id => [id, records[id]]));
    if (!await write(() => store.removeAll(ids))) return;
    undo = null; asking = null; render(true);
    offerUndo('見本を消しました。', () => write(() => store.saveAll(before)));
  },
};
// ファイルを渡す。iPhone版では共有の画面を出す。取りやめたときと、作れなかったときは false
async function give(name, type, text) {
  if (!native) { download(name, type, text); return true; }
  try { return await native.share(name, text); }
  catch { toast('ファイルを渡せませんでした。空き容量を確かめて、もう一度押してください。'); return false; }
}
async function copyText(text) {
  try { await (native ? native.copy(text) : navigator.clipboard.writeText(text)); toast('コピーしました。'); }
  catch { toast('コピーできませんでした。'); }
}
main.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !records) return;
  const d = b.dataset;
  if (d.do) actions[d.do]();
  else if (d.edit) openEdit(d.edit);
  else if (d.view) { boardView = d.view; if (onCompany(location.hash)) location.hash = 'board'; else render(true); }
  else if (d.hide) { stamp(d.hide, Date.now()); render(true); }
  else if (d.names) { opened = opened === d.names ? '' : d.names; render(true); }
  else if ('type' in d) { type = d.type; render(true); }
  else if ('course' in d) { course = d.course; render(true); }
  else if (d.kind) save(d.id, { course: find(d.id).course === d.kind ? '' : d.kind }); // もう一度押すと、区分なしに戻す
  else if ('only' in d) { only = d.only; render(true); }
  else if (d.tab) { tab = d.tab; render(true); }
  else if (d.month) { const m = shownMonth(); m.setMonth(m.getMonth() + Number(d.month)); month = iso(m).slice(0, 7) === iso(new Date()).slice(0, 7) ? null : m; day = ''; render(true); }
  else if (d.day) { day = day === d.day ? '' : d.day; render(true); }
  else if (d.rate) save(d.id, { rate: find(d.id).rate === Number(d.rate) ? 0 : Number(d.rate) }); // 同じ星をもう一度押すと消す
  else if (d.move) save(d.id, { stage: STAGES[d.move] });
  else if (d.end) save(d.id, { end: d.end });
  else if ('event' in d) openEvent(d.id, d.event, d.date);
  else if ('memo' in d) openMemo(d.id, d.memo);
  else if ('sheet' in d) openSheet(d.sheet, d.company);
  else if (d.dup) openSheet('', '', d.dup);
  else if (d.copy) copyText(records[d.copy].a);
  else if (d.back) save(d.back, { status: 'deck', later: 0 }).then(ok => { if (ok) toast(`「${find(d.back).name}」を「さがす」に戻しました。`); });
  else if (d.grade) { grading = d.grade; location.hash = 'compare'; }
  else if (d.open && grading === d.open) endGrading();
  else if (d.open) { // 上の会社の欄が閉じると行がずれるので、押した行を同じ高さに保つ
    const y = b.getBoundingClientRect().top;
    grading = d.open; render(true);
    scrollBy(0, main.querySelector('.rank.open').getBoundingClientRect().top - y);
  }
  else if (d.weight) saveWeights({ ...weights(), [d.weight]: Number(d.v) });
  else if (d.score) { const c = find(d.id), scores = { ...c.scores }; scores[d.score] === Number(d.v) ? delete scores[d.score] : scores[d.score] = Number(d.v); save(d.id, { scores }); } // 同じ数字をもう一度押すと消す
  else if (d.ask) { asking = d.ask; askFrom = location.hash; location.hash = 'cards'; }
  else if (d.reason) {
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    save(asking, { reasons: [...main.querySelectorAll('[aria-pressed=true]')].map(x => x.dataset.reason) });
  }
});
main.addEventListener('change', async e => {
  if (e.target.id === 'why') saveWhy();
  const { check, id } = e.target.dataset, done = e.target.checked;
  if (!check) return;
  const mark = done => { const x = itemOf('events', id, check); return x && saveItem('events', id, { ...x, done }); };
  if (done) justDone.add(id + check); else justDone.delete(id + check);
  if (!await mark(done)) { justDone.delete(id + check); return render(true); } // 保存できなければ印も戻す
  if (!done) return;
  native?.tap();
  // 済みにしたら、続けてすることを1回で終われるように出す。勝手には進めない
  const c = find(id), x = itemOf('events', id, check), acts = ['元に戻す', () => { justDone.delete(id + check); mark(false); }];
  if (isMeet(x.title)) acts.unshift('記録を書く', () => openMemo(id, '', { title: x.title, ...(x.date && { date: x.date }) }));
  else if ((isEs(x.title) || /テスト|test/i.test(x.title)) && STAGES.indexOf(c.stage || STAGES[0]) < 2) acts.unshift('書類提出に進める', () => save(id, { stage: STAGES[2] }));
  toast(`${x.title}を済みにしました。`, ...acts);
  setTimeout(() => { if (justDone.delete(id + check) && location.hash === '#plan') render(); }, 8000); // ほかの画面には関係がない。描き直すと、探す欄に打っている途中の文字が切れる
});
main.addEventListener('input', e => { if (e.target.id === 'why') { clearTimeout(whyTimer); whyTimer = setTimeout(saveWhy, 500); } });
main.addEventListener('change', e => { if (e.target.id === 'co-sort') { sortBy = e.target.value; render(true); } });
main.addEventListener('input', e => { if (e.target.id === 'co-find') { word = e.target.value.trim(); $('co-list').innerHTML = boardList(); } if (e.target.id === 'es-find') { query = e.target.value.trim(); $('es-list').innerHTML = sheetList(); } });
// PCでは、かんばんのカードを別の段階へドラッグできる
main.addEventListener('dragstart', e => { const card = e.target.closest?.('.mini'); if (card) e.dataTransfer.setData('text/plain', card.dataset.id); });
main.addEventListener('dragover', e => { if (e.target.closest?.('.lane')) e.preventDefault(); });
main.addEventListener('drop', e => {
  const lane = e.target.closest?.('.lane'), id = e.dataTransfer.getData('text/plain');
  if (lane && find(id)) { e.preventDefault(); save(id, { stage: lane.dataset.lane }); }
});
addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return; // Alt+← は、ブラウザの「戻る」
  if (win || !$('card') || ![document.body, main, $('card')].includes(e.target)) return; // ボタンやタブに焦点があるときは、会社を決めない
  if (e.key === 'ArrowRight') decide('like');
  if (e.key === 'ArrowLeft') decide('pass');
});

// ===== 画面の行き来 =====
// 会社のページから一覧に戻ったとき、見ていた位置から続けられるようにする
let here = location.hash, listFrom = '', briefFrom = ''; // いまの画面と、会社のページや「面接の前に見る」を開く前にいた画面
const spots = {};                        // 画面ごとの位置
const onCompany = hash => /^#[cp]-/.test(hash);
history.scrollRestoration = 'manual';
addEventListener('hashchange', () => {
  const to = location.hash, before = here;
  if (to === here) return;
  saveWhy(); // 画面を作り直す前に、書きかけのひとことを保存する
  if (win) closeWin(); // ブラウザの「戻る」で窓だけが残らないように。書きかけは控えてある
  here = to;
  spots[before] = { y: scrollY, side: main.querySelector('.kanban')?.scrollLeft };
  const asked = askFrom && to === askFrom, back = onCompany(before) && to === listFrom;
  if (askFrom && to !== '#cards') { asking = null; askFrom = ''; }
  else if (onCompany(to) && !onCompany(before)) listFrom = before;
  if (/^#p-/.test(to)) briefFrom = onCompany(before) ? '' : before;
  if (to !== '#compare') { grading = held = rankWas = null; weighing = false; }
  if (to !== '#board' && !(word && onCompany(to))) { finding = false; word = ''; } // 探して開いた会社から戻ったら、続きから見られるように残す
  tab = asked ? 'info' : 'plan';
  render(true);
  const depth = h => (/^#p-/.test(h) ? 2 : onCompany(h) ? 1 : 0), step = depth(to) - depth(before);
  enter(step > 0 ? 24 : step < 0 ? -24 : 0);
  const spot = back && spots[to];
  if (spot && main.querySelector('.kanban')) main.querySelector('.kanban').scrollLeft = spot.side || 0;
  scrollTo(0, spot ? spot.y : 0);
  if (grading) main.querySelector('.rank.open')?.scrollIntoView();
});

// ===== 画面を離れるときと、戻ってきたとき =====
function leave() { keepDraft(); saveWhy(); remind(0); }
// 開いたまま日付が変わることも、ほかのタブで直していることもある。戻ってきたら読み直して描く
function comeBack() {
  if (!records || win) return;
  refresh();
  render(!asking);
}
document.addEventListener('visibilitychange', () => (document.hidden ? leave() : comeBack()));
addEventListener('pagehide', () => { leave(); history.scrollRestoration = 'auto'; }); // 読み直しのときの位置は、ブラウザに任せる
addEventListener('pageshow', e => { history.scrollRestoration = 'manual'; if (e.persisted) comeBack(); });
// 出したままの画面でも、日付や時刻が変わったら知らせを直す
setInterval(() => { if (records && !win && !document.hidden && clockMark() !== shown) comeBack(); }, 60000); // 窓が開いていれば、閉じたあとの回で描き直す

// ===== 開始 =====
// 画面が更新で読み直されたとき、書きかけの入力を戻す
let draft = null;
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({
  asking, why: $('why')?.value, editing,
  open: $('edit').open ? 'edit' : $('bulk').open ? 'bulk' : '',
  fields: FIELDS.map(f => $('f-' + f).value), names: $('b-names').value,
}));
function restore() {
  const d = draft; draft = null;
  if (!d) return;
  if (d.asking && find(d.asking)) { asking = d.asking; render(true); if ($('why') && d.why != null) $('why').value = d.why; }
  if (d.open === 'edit' && (!d.editing || find(d.editing))) { openEdit(d.editing); FIELDS.forEach((f, i) => { $('f-' + f).value = d.fields[i]; }); }
  if (d.open === 'bulk') { openBulk(); $('b-names').value = d.names; }
}
async function start(saved) {
  draft = saved && saved.fields ? saved : null;
  let first = true;
  const open = () => openStore(
    all => { records = all; render(); remind(); if (first) { first = false; queueMicrotask(restore); } },
    text => { records ? toast(text) : main.innerHTML = `<p class="lead">${esc(text)}</p>`; });
  if (native) {
    try { store = await open(); } catch { return native.cannotRead(main, start); }
    native.ready({ leave, comeBack: () => { comeBack(); remind(0); }, company: id => { location.hash = find(id) ? page({ id }) : 'board'; } });
  } else store = await open();
  $('where').textContent = store.where; $('where').hidden = !store.blocked;
  if (!records) return;
  render(!asking); // 保存場所の説明や、読めなかった記録の知らせは、ここで初めて出せる
  if (!win) offerDraft();
  if (disk.reset) dated(withDue()[0]?.due); // 通知の設定も読めなかったので、聞き直す
  if (disk.lost) toast(disk.lost);
}
hot?.ready ? hot.ready(start) : start(hot?.data);
}
