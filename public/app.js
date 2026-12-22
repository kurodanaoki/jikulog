{
// ===== 決まりごと =====
const REASONS = ['事業内容', '職種・技術', '勤務地', '働き方', '給与・待遇', '人・雰囲気', '成長できるか', '安定性'];
const STAGES = ['気になる', '応募準備', '書類提出済み', '面接中', '内定', '終了'];

const $ = id => document.getElementById(id);
const main = $('main');
// 入力された文字をそのままHTMLに混ぜると壊れるので、記号を無害な形に置き換える
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ===== アプリの状態 =====
let store = null;
let records = null;   // 保存済みの記録 {id: 記録}。nullは「まだ読めていない」
let asking = null;    // いま理由を聞いている会社のid
let undo = null;      // 1つ戻すための控え {id, before}
let editing = null;   // 編集中の会社のid（nullなら新規追加）
let dragging = false;

// ===== データの取り出し =====
// 最初から入っている会社は、触るまで保存しない。触った分だけ記録を上に重ねる。
function companies() {
  const list = STARTER.map((c, i) => ({ status: 'deck', at: i, ...c, ...records[c.id] }));
  for (const id in records) if (!id.startsWith('e-') && !STARTER.some(c => c.id === id)) list.push({ ...records[id], id });
  return list.map(shape).filter(c => c.status !== 'gone');
}
// 足りない項目を補う。前の版は締切を1つしか持てなかったので、予定の一覧に直して読む
function shape({ due, next, ...c }) {
  if (next && !due && !c.events) c.note = [c.note, `次にやること：${next}`].filter(Boolean).join('\n'); // 日付のない「次にやること」はメモに移す
  const events = c.events || (due ? [{ id: 'old', date: due, time: '', title: next || '締切', done: false }] : []);
  return { ...c, reasons: c.reasons || [], notes: c.notes || [], hist: c.hist || (c.stage ? [c.stage] : []), events: [...events].sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'))) };
}
const sheets = () => Object.entries(records).filter(([id]) => id.startsWith('e-')).map(([id, r]) => ({ ...r, id })).sort((a, b) => b.at - a.at);
const isDone = c => c.stage === '終了' || c.stage === '内定';
const comingUp = c => (isDone(c) && c.stage === '終了' ? null : c.events.find(e => !e.done));   // その会社の、次の予定
// 進行中の会社の予定を、日付順に1列に並べる
const agenda = () => companies().filter(c => c.status === 'like' && c.stage !== '終了')
  .flatMap(c => c.events.map(e => ({ ...e, c }))).sort((x, y) => (x.date + (x.time || '99')).localeCompare(y.date + (y.time || '99')));
const find = id => companies().find(c => c.id === id);
// 自分で足した会社を先に、「あとで」にした会社を最後に出す
const deck = () => companies().filter(c => c.status === 'deck')
  .sort((a, b) => (a.later || 0) - (b.later || 0) || (a.id.startsWith('s-') - b.id.startsWith('s-')) || a.at - b.at);

async function save(id, change) {
  // 「1つ戻す」は会社の記録を丸ごと前に戻す。判断の後に予定などを足していたら、それまで消えるので戻せなくする
  if (undo && undo.id === id && !change.status && !Object.keys(change).every(k => k === 'reasons' || k === 'why')) undo = null;
  const { id: _, ...rec } = { ...find(id), ...change };
  // どの段階まで進んだかを残しておく。「終了」にした後も、通過率を計算できるようにするため
  // 段階を前に戻したときは押し間違いの訂正とみなし、それより先の記録を消す
  if (rec.status === 'like' && rec.stage && rec.hist.at(-1) !== rec.stage) {
    const past = rec.stage === '終了' ? rec.hist : rec.hist.filter(s => s !== '終了' && STAGES.indexOf(s) <= STAGES.indexOf(rec.stage));
    rec.hist = [...past, rec.stage].slice(-20);
  }
  try { await store.save(id, rec); }
  catch { toast('保存できませんでした。通信を確認して、もう一度操作してください。'); }
}
async function putBack(id, before) {
  try { before ? await store.save(id, before) : await store.remove(id); }
  catch { toast('元に戻せませんでした。もう一度操作してください。'); }
}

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
const dateText = due => { const [, m, d] = due.split('-').map(Number); return `${m}月${d}日`; };

// ===== めくる画面 =====
function viewCards() {
  if (asking && find(asking)) return viewAsk(find(asking));
  asking = null;
  const list = deck();
  if (!list.length) return `<section class="empty"><h2>カードを全部めくりました</h2>
    <p>気になる会社を足すと、ここに並びます。</p>
    <div class="row"><button class="blue" data-do="add">会社を追加</button><button data-do="bulk">まとめて追加</button><button data-do="undo" ${undo ? '' : 'hidden'}>1つ戻す</button></div></section>`;
  const c = list[0];
  return `<div class="stack" data-left="${Math.min(list.length - 1, 2)}">
    <article class="card" id="card" tabindex="0" aria-label="${esc(c.name)}のカード。右矢印で気になる、左矢印で見送り">
      <span class="stamp yes" aria-hidden="true">気になる</span><span class="stamp no" aria-hidden="true">見送り</span>
      <h2><mark>${esc(c.name)}</mark></h2>
      <p class="biz">${esc(c.biz) || '事業内容はまだ書かれていません。'}</p>
      <p class="place">${esc(c.place) || '勤務地は未記入'}</p>
      ${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}
      ${link(c)}
    </article></div>
  <div class="choose"><button data-do="pass">見送り</button><button data-do="later" ${list.length > 1 ? '' : 'disabled'}>あとで</button><button class="blue" data-do="like">気になる</button></div>
  <div class="under"><span>残り${list.length}社</span><button class="plain" data-do="undo" ${undo ? '' : 'disabled'}>1つ戻す</button><button class="plain" data-do="bulk">まとめて追加</button></div>`;
}
const link = c => /^https:\/\//.test(c.url || '') ? `<a class="site" href="${esc(c.url)}" target="_blank" rel="noopener">サイトを見る</a>` : '';

// 決めた直後に理由を聞く画面
function viewAsk(c) {
  const like = c.status === 'like';
  return `<section class="ask ${like ? 'like' : 'pass'}">
    <p>${esc(c.name)}を「${like ? '気になる' : '見送り'}」にしました</p>
    <h2>${like ? 'どこが気になりましたか' : 'どこが合いませんでしたか'}</h2>
    <div class="chips">${REASONS.map(r => `<button data-reason="${r}" aria-pressed="${c.reasons.includes(r)}">${r}</button>`).join('')}</div>
    <label for="why">ひとこと（なくてもよい）</label>
    <textarea id="why" rows="2" maxlength="300" placeholder="${like ? '例：自分が使っているサービスを作れる' : '例：転勤が多そう'}">${esc(c.why)}</textarea>
    <div class="row"><button class="main" data-do="next">次の会社へ</button><button data-do="undo" ${undo && undo.id === c.id ? '' : 'hidden'}>判断を取り消す</button></div>
  </section>`;
}

function decide(status) {
  const c = deck()[0];
  if (!c) return;
  undo = { id: c.id, before: records[c.id] || null };
  asking = c.id;
  save(c.id, { status, at: Date.now(), stage: c.stage || STAGES[0], reasons: [], why: '' });
}

// ===== 選考画面 =====
let boardView = 'list'; // list=締切が近い順 / kanban=段階ごと
const stars = c => `<span class="rate" role="group" aria-label="志望度">${[1, 2, 3, 4, 5].map(n => `<button class="${n <= (c.rate || 0) ? 'on' : ''}" data-rate="${n}" data-id="${esc(c.id)}" aria-label="志望度${n}" aria-pressed="${n === c.rate}">★</button>`).join('')}</span>`;
const stageSelect = c => `<select id="st-${esc(c.id)}" data-stage="${esc(c.id)}" aria-label="${esc(c.name)}の段階">${STAGES.map(s => `<option ${s === c.stage ? 'selected' : ''}>${s}</option>`).join('')}</select>`;
const whenText = e => dateText(e.date) + (e.time ? ` ${e.time}` : '');
const badge = e => `<b class="days ${daysLeft(e.date) <= 3 ? 'near' : ''}">${dueText(e.date)}</b>`;

// 通過率。結果を待っている会社は、分母に入れない
function progress() {
  const like = companies().filter(c => c.status === 'like');
  const reached = c => Math.max(...[...c.hist, c.stage].map(s => (s === '終了' ? -1 : STAGES.indexOf(s))));
  const at = n => like.filter(c => reached(c) >= n);
  const applied = at(2), passed = at(3), offers = at(4);
  const decided = applied.filter(c => c.stage !== '書類提出済み').length;
  return { applied: applied.length, passed: passed.length, offers: offers.length, rate: decided ? Math.round(passed.length / decided * 100) : null };
}

function viewBoard() {
  const like = companies().filter(c => c.status === 'like');
  const pass = companies().filter(c => c.status === 'pass').sort((x, y) => y.at - x.at);
  const key = c => { const e = comingUp(c); return e ? e.date + (e.time || '99') : '9999'; };
  like.sort((x, y) => isDone(x) - isDone(y) || key(x).localeCompare(key(y)) || (y.rate || 0) - (x.rate || 0) || y.at - x.at);
  const p = progress();
  return `<section>
    ${like.length ? `<div class="stats"><div><b>${p.applied}</b>応募</div><div><b>${p.passed}</b>書類通過</div><div><b>${p.offers}</b>内定</div><div><b>${p.rate === null ? '−' : p.rate + '<small>%</small>'}</b>書類通過率</div></div>
      <div class="seg" role="group" aria-label="並べ方"><button data-view="list" aria-pressed="${boardView === 'list'}">締切が近い順</button><button data-view="kanban" aria-pressed="${boardView === 'kanban'}">段階ごと</button></div>`
    : '<h2 class="big">気になる会社がまだありません</h2><p class="lead">カードをめくって「気になる」を選ぶと、ここで選考を管理できます。</p><div class="row"><a class="btn main" href="#cards">カードをめくる</a><button data-do="add">会社を追加</button></div>'}
    ${boardView === 'kanban' && like.length ? `<div class="kanban">${STAGES.map((s, i) => { const list = like.filter(c => (c.stage || STAGES[0]) === s); return `<section class="lane" data-lane="${s}"><h3>${s}<span>${list.length}</span></h3>${list.map(c => {
        const e = comingUp(c);
        return `<article class="mini" draggable="true" data-id="${esc(c.id)}"><a href="#c-${esc(c.id.replace('-', '_'))}">${esc(c.name)}</a>${e ? `<p>${whenText(e)} ${esc(e.title)}</p>${badge(e)}` : ''}
          <div class="moves"><button data-move="${i - 1}" data-id="${esc(c.id)}" ${i ? '' : 'disabled'} aria-label="${esc(c.name)}を前の段階へ">←</button><button data-move="${i + 1}" data-id="${esc(c.id)}" ${i < STAGES.length - 1 ? '' : 'disabled'} aria-label="${esc(c.name)}を次の段階へ">→</button></div></article>`;
      }).join('') || '<p class="none">なし</p>'}</section>`; }).join('')}</div>`
    : `<ul class="list">${like.map(c => { const e = comingUp(c); return `<li class="${isDone(c) ? 'done' : ''}">
      <a class="who" href="#c-${esc(c.id.replace('-', '_'))}"><strong>${esc(c.name)}</strong>
        <span>${e ? `${whenText(e)} ${esc(e.title)}` : '予定はまだありません'}</span></a>
      ${e ? badge(e) : ''}
      <div class="tail">${stageSelect(c)}${stars(c)}</div>
    </li>`; }).join('')}</ul>`}
    ${pass.length ? `<details><summary>見送った会社（${pass.length}社）</summary><ul class="list">${pass.map(c => `<li>
      <div class="who"><strong>${esc(c.name)}</strong><span>${esc([c.reasons.join('、'), c.why].filter(Boolean).join('：')) || '理由は未記入'}</span></div>
      <button data-back="${esc(c.id)}" aria-label="${esc(c.name)}をカードに戻す">カードに戻す</button></li>`).join('')}</ul></details>` : ''}
  </section>`;
}

// ===== 会社ごとの画面 =====
const eventRow = (e, c, showName) => `<li class="${e.done ? 'done' : ''}">
    <label class="check"><input type="checkbox" data-check="${esc(e.id)}" data-id="${esc(c.id)}" ${e.done ? 'checked' : ''} aria-label="${esc(e.title)}を済みにする"></label>
    <button class="ev" data-event="${esc(e.id)}" data-id="${esc(c.id)}"><strong>${esc(e.title)}</strong><span>${whenText(e)}${showName ? `・${esc(c.name)}` : ''}</span></button>
    ${e.done ? '' : badge(e)}
    <a class="cal" href="${esc(googleCalendarUrl({ name: c.name, next: e.title, due: e.date, time: e.time }))}" target="_blank" rel="noopener" aria-label="${esc(e.title)}をGoogleカレンダーに入れる">Googleカレンダーへ</a></li>`;
const web = (url, text) => (/^https?:\/\//.test(url || '') ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${text}</a>` : '');
function viewCompany(c) {
  const es = sheets().filter(s => s.company === c.id);
  return `<section class="company"><a class="back" href="#board">選考の一覧へ</a>
    <h2 class="big">${esc(c.name)}</h2>
    <p class="lead">${esc([c.place, c.biz].filter(Boolean).join('。')) || '会社の説明は、まだ書かれていません。'}</p>
    <div class="tail">${stageSelect(c)}${stars(c)}</div>
    <div class="row">${web(c.url, '採用ページ')}${web(c.mypage, 'マイページ')}<button data-edit="${esc(c.id)}">会社の情報を編集</button></div>

    <h3>予定</h3>
    ${c.events.length ? `<ul class="list events">${c.events.map(e => eventRow(e, c)).join('')}</ul>` : '<p>ESの締切や面接の日を入れると、近い順に知らせます。</p>'}
    <div class="row"><button data-event="" data-id="${esc(c.id)}">予定を足す</button></div>

    <h3>面接・説明会の記録</h3>
    ${c.notes.map(n => `<button class="memo" data-memo="${esc(n.id)}" data-id="${esc(c.id)}"><strong>${esc(n.title) || '無題'}</strong>${n.date ? `<span>${dateText(n.date)}</span>` : ''}<p>${esc(n.text)}</p></button>`).join('') || '<p>聞かれたことを残しておくと、次の面接の前に見返せます。</p>'}
    <div class="row"><button data-memo="" data-id="${esc(c.id)}">記録を足す</button></div>

    <h3>ES</h3>
    ${es.map(sheetCard).join('') || '<p>この会社の回答は、まだありません。</p>'}
    <div class="row"><button data-sheet="" data-company="${esc(c.id)}">回答を書く</button></div>

    <h3>選んだ理由</h3>
    <p>${esc([c.reasons.join('、'), c.why].filter(Boolean).join('：')) || 'まだ付けていません。'}</p>
    <div class="row"><button data-ask="${esc(c.id)}">理由を${c.reasons.length ? '直す' : '付ける'}</button></div>
    ${c.note ? `<h3>メモ</h3><p class="note">${esc(c.note)}</p>` : ''}
  </section>`;
}

// ===== 予定の画面 =====
let month = null; // 表示中の月の1日
const iso = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
function viewPlan() {
  const now = new Date();
  month = month || new Date(now.getFullYear(), now.getMonth(), 1);
  const all = agenda(), left = all.filter(e => !e.done);
  const late = left.filter(e => daysLeft(e.date) < 0), soon = left.filter(e => daysLeft(e.date) >= 0);
  const first = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
  const weeks = Math.ceil((month.getDay() + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i), key = iso(d), list = all.filter(e => e.date === key);
    return `<div class="cell ${d.getMonth() === month.getMonth() ? '' : 'out'} ${key === iso(now) ? 'today' : ''}"><span>${d.getDate()}</span>${list.slice(0, 2).map(e => `<button class="${e.done ? 'done' : ''}" data-event="${esc(e.id)}" data-id="${esc(e.c.id)}" aria-label="${dateText(key)} ${esc(e.c.name)} ${esc(e.title)}">${esc(e.c.name)}</button>`).join('')}${list.length > 2 ? `<small>ほか${list.length - 2}</small>` : ''}</div>`;
  }).join('');
  return `<section><h2 class="big">${soon[0] ? `次は<span class="nb">${dateText(soon[0].date)}、</span>${esc(soon[0].c.name)}` : '予定はまだありません'}</h2>
    <p class="lead">${soon[0] ? `${esc(soon[0].title)}（${dueText(soon[0].date)}）` : '選考中の会社のページから、締切や面接の日を足せます。'}</p>
    <div class="month"><button data-month="-1" aria-label="前の月">←</button><h3>${month.getFullYear()}年${month.getMonth() + 1}月</h3><button data-month="1" aria-label="次の月">→</button></div>
    <div class="grid">${[...'日月火水木金土'].map(w => `<b>${w}</b>`).join('')}${cells}</div>
    ${late.length ? `<h3>過ぎている予定</h3><ul class="list events">${late.map(e => eventRow(e, e.c, true)).join('')}</ul>` : ''}
    ${soon.length ? `<h3>これから</h3><ul class="list events">${soon.map(e => eventRow(e, e.c, true)).join('')}</ul>
      <div class="row"><button data-do="calendar">まとめてカレンダーに入れる（${soon.length}件）</button></div>` : ''}
  </section>`;
}

// ===== ESの画面 =====
let query = '';
const count = s => [...s.replace(/\r?\n/g, '')].length; // 改行は数えない。絵文字なども1文字と数える
const sheetCard = s => `<article class="es"><button data-sheet="${esc(s.id)}"><strong>${esc(s.q) || '設問は未記入'}</strong>
    <span>${esc(s.company && find(s.company)?.name || '共通')}・${count(s.a)}${s.limit ? ` / ${s.limit}` : ''}字${s.limit && count(s.a) > s.limit ? '（超過）' : ''}</span><p>${esc(s.a)}</p></button>
    <div><button data-copy="${esc(s.id)}">コピー</button><button data-dup="${esc(s.id)}">複製して別の会社用に</button></div></article>`;
function sheetList() {
  const list = sheets().filter(s => !query || (s.q + s.a + (find(s.company)?.name || '')).includes(query));
  return list.map(sheetCard).join('') || `<p class="lead">${query ? '見つかりませんでした。' : 'よく聞かれる設問から書いておくと、ほかの会社でも使い回せます。'}</p>`;
}
const viewSheets = () => `<section><h2 class="big">ESの回答 ${sheets().length}件</h2>
    <div class="row"><button class="main" data-sheet="">回答を書く</button></div>
    ${sheets().length > 1 ? `<label for="es-find">設問、回答、会社名で探す</label><input id="es-find" type="search" value="${esc(query)}" autocomplete="off">` : ''}
    <div id="es-list">${sheetList()}</div></section>`;

// カレンダーに入れるのは、進行中の会社の、今日以降の予定だけ
const withDue = () => agenda().filter(e => !e.done && daysLeft(e.date) >= 0).map(e => ({ id: `${e.c.id}-${e.id}`, name: e.c.name, next: e.title, due: e.date, time: e.time }));

// ===== 記録の画面 =====
const BACKUP_AT = 'jikulog-backup-at'; // 最後に書き出した日時
function lastBackup() {
  let at = 0;
  try { at = Number(localStorage.getItem(BACKUP_AT)); } catch {}
  if (!at) return 'まだ書き出していません';
  const days = Math.floor((Date.now() - at) / 86400000);
  return days < 1 ? '24時間以内に書き出しています' : `最後に書き出したのは${days}日前です`;
}
function viewData() {
  const n = Object.keys(records).length;
  return `<section><h2 class="big">${n ? lastBackup() : '記録はまだありません'}</h2>
    <p class="lead">記録はこのブラウザの中だけにあります。週に1回ほど書き出しておくと、機種変更や履歴の削除があっても元に戻せます。</p>
    <div class="row"><button class="main" data-do="export" ${n ? '' : 'disabled'}>記録を書き出す</button><button data-do="import">記録を読み込む</button></div>
    <h3>別の端末に移すとき</h3>
    <p>書き出したファイルを自分宛てにメールやクラウドで送り、移したい端末で「記録を読み込む」から選びます。読み込んだ会社は上書きされ、ファイルにない会社はそのまま残ります。</p>
    <p>ファイルには、会社名、理由、面接の記録、ESがそのまま入ります。ほかの人に渡さないでください。</p>
    <h3>記録の扱い</h3>
    <p>${esc(store?.where || '')}</p>
    <p>ページの配信にGitHub PagesまたはCloudflare、文字の表示にGoogle Fontsを使っています。そのとき、IPアドレスなどの接続情報がそれぞれの会社に届きます。「Googleカレンダーへ」を押したときだけ、会社名と予定がGoogleに送られます。</p>
    <h3>会社の情報について</h3>
    <p>最初から入っているカードは、公開されている会社概要を2026年12月22日に確認し、短くまとめたものです。各社とは関係のない個人が作っています。応募の前に、必ず公式サイトを見てください。</p>
    ${/^https:\/\//.test(CONTACT_URL) ? `<p><a class="btn" href="${esc(CONTACT_URL)}" target="_blank" rel="noopener">問い合わせ</a></p>` : ''}
  </section>`;
}
$('file').onchange = async () => {
  const file = $('file').files[0];
  $('file').value = ''; // 同じファイルをもう一度選べるように
  if (!file) return;
  try {
    const got = readBackup(await file.text(), STAGES, REASONS);
    const n = Object.keys(got).length, over = Object.keys(got).filter(id => records[id]).length;
    if (over && !confirm(`${n}社を読み込みます。そのうち${over}社は、今の記録がファイルの内容で上書きされます。よろしいですか。`)) return;
    undo = null; asking = null;
    await store.saveAll(got);
    render(true);
    toast(`${n}社の記録を読み込みました。`);
  } catch (e) { toast(e instanceof Error && !e.name.startsWith('Quota') ? e.message : '保存できませんでした。ブラウザの空き容量を確認してください。'); }
};

// ===== 軸の画面 =====
// 理由ごとに「気になる」と「見送り」で何回選ばれたかを数える
function countReasons(list) {
  return REASONS.map(name => ({
    name,
    like: list.filter(c => c.status === 'like' && c.reasons.includes(name)).length,
    pass: list.filter(c => c.status === 'pass' && c.reasons.includes(name)).length,
  }));
}
// 最も多い理由。同数が3つ以上なら、まだ傾向とは言えないので出さない
function topReasons(rows, side) {
  const max = Math.max(...rows.map(r => r[side]));
  const top = rows.filter(r => max > 0 && r[side] === max).map(r => `「${r.name}」`);
  return top.length > 2 ? '' : top.join('と');
}
function axisSentence(rows, n) {
  if (!n) return '理由を残すと、軸が見えてきます';
  const like = topReasons(rows, 'like'), pass = topReasons(rows, 'pass');
  if (like && pass) return `${like}で選び、${pass}で見送っている`;
  if (like) return `${like}で選んでいる`;
  if (pass) return `${pass}で見送っている`;
  return '理由が分かれていて、まだ傾向はありません';
}
function viewAxis() {
  const judged = companies().filter(c => (c.status === 'like' || c.status === 'pass') && c.reasons.length);
  const rows = countReasons(judged).sort((a, b) => (b.like + b.pass) - (a.like + a.pass));
  const max = Math.max(1, ...rows.flatMap(r => [r.like, r.pass]));
  const words = companies().filter(c => c.why && (c.status === 'like' || c.status === 'pass'));
  return `<section><h2 class="big">${axisSentence(rows, judged.length)}</h2>
    <p class="lead">${judged.length < 5 ? `理由を付けた会社は${judged.length}社です。5社くらいまでは目安として見てください。` : `理由を付けた${judged.length}社の集計です。`}</p>
    <div class="bars"><div class="legend"><span>見送った理由</span><span></span><span>気になった理由</span></div>
    ${rows.map(r => `<div class="bar"><span class="l"><i style="width:${r.pass / max * 100}%"></i><b>${r.pass}</b></span><span class="n">${r.name}</span><span class="r"><i style="width:${r.like / max * 100}%"></i><b>${r.like}</b></span></div>`).join('')}</div>
    ${words.length ? `<h3>自分の言葉</h3><ul class="words">${words.map(c => `<li><strong>${esc(c.name)}</strong><span>${c.status === 'like' ? '気になる' : '見送り'}</span><p>${esc(c.why)}</p></li>`).join('')}</ul>` : ''}
    ${judged.length || words.length ? '<div class="row"><button class="main" data-do="copy">ESの下書き用にコピー</button></div>' : '<div class="row"><a class="btn" href="#cards">カードをめくる</a></div>'}
  </section>`;
}
function axisText() {
  const judged = companies().filter(c => (c.status === 'like' || c.status === 'pass') && (c.reasons.length || c.why));
  const line = c => `・${c.name}：${[c.reasons.join('、'), c.why].filter(Boolean).join('。')}`;
  const part = s => judged.filter(c => c.status === s).map(line).join('\n') || '・なし';
  const rows = countReasons(judged);
  return `【傾向】${axisSentence(rows, judged.filter(c => c.reasons.length).length)}\n\n【気になった会社と理由】\n${part('like')}\n\n【見送った会社と理由】\n${part('pass')}`;
}

// ===== 描画 =====
// URLの # の後ろで画面を決める。会社ごとの画面は #c-会社のid（idの - は _ に変えてある）
const VIEWS = { cards: viewCards, board: viewBoard, plan: viewPlan, es: viewSheets, axis: viewAxis, data: viewData };
function route() {
  const name = location.hash.slice(1);
  if (name.startsWith('c-') && records) { const c = find(name.slice(2).replace('_', '-')); return c ? { name: 'board', c } : { name: 'board' }; }
  return { name: VIEWS[name] ? name : 'cards' };
}
// 今日と明日の予定は、どの画面を開いても最初に目に入るようにする
function notice() {
  const near = agenda().filter(e => !e.done && daysLeft(e.date) >= 0 && daysLeft(e.date) <= 1);
  navigator.setAppBadge?.(near.length).catch(() => {}); // ホーム画面のアイコンに件数を出す（対応している端末だけ）
  return near.length ? `<a class="notice" href="#plan">${near.slice(0, 2).map(e => `${dueText(e.date)}${e.time ? ' ' + e.time : ''}：${esc(e.c.name)} ${esc(e.title)}`).join('<br>')}${near.length > 2 ? `<br>ほか${near.length - 2}件` : ''}</a>` : '';
}
let drawn = '';
function render(force) {
  if (!records || dragging) return;
  // 理由を書いている最中に描き直すと入力が消えるので、同じ会社なら触らない
  const now = route();
  const key = now.name === 'cards' && asking ? 'ask:' + asking + (find(asking)?.status || '') : '';
  if (!force && key && key === drawn) return;
  drawn = key;
  const focusId = document.activeElement?.id;
  const open = main.querySelector('details')?.open;
  const side = main.querySelector('.kanban')?.scrollLeft;
  main.innerHTML = (now.name === 'plan' || now.name === 'data' ? '' : notice()) + (now.c ? viewCompany(now.c) : VIEWS[now.name]());
  if (side && main.querySelector('.kanban')) main.querySelector('.kanban').scrollLeft = side;
  if (open && main.querySelector('details')) main.querySelector('details').open = true;
  if (focusId && main.contains($(focusId))) $(focusId).focus({ preventScroll: true });
  document.querySelectorAll('nav a').forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + now.name));
  const card = $('card');
  if (card) enableSwipe(card);
}
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4000);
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

// ===== 追加と編集 =====
const FIELDS = ['name', 'biz', 'place', 'url', 'mypage', 'note'];
function openEdit(id) {
  if (!records) return;
  editing = id;
  const c = id ? find(id) : {};
  $('edit-title').textContent = id ? c.name : '会社を追加';
  FIELDS.forEach(f => { $('f-' + f).value = c[f] || ''; });
  $('f-del').hidden = !id; $('f-err').hidden = true;
  $('edit').showModal();
}
const newId = () => 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const v = Object.fromEntries(FIELDS.map(f => [f, $('f-' + f).value.trim()]));
  if (!v.name) { $('f-err').hidden = false; $('f-name').focus(); return; }
  const id = editing || newId();
  $('edit').close();
  if (editing) return save(id, v);
  await save(id, { ...v, status: 'deck', at: Date.now(), reasons: [] });
  asking = null; location.hash = 'cards'; render(true);
});
$('bulk-form').addEventListener('submit', e => {
  e.preventDefault();
  // すでにある会社と、貼り付けた中での重複は除く
  const have = new Set(companies().map(c => c.name));
  const names = [...new Set($('b-names').value.split('\n').map(s => s.trim().slice(0, 80)).filter(Boolean))].filter(n => !have.has(n)).slice(0, 100);
  names.forEach((name, i) => save(newId(), { name, status: 'deck', at: Date.now() + i, reasons: [] }));
  $('b-names').value = ''; $('bulk').close();
  toast(names.length ? `${names.length}社をカードにしました。` : '新しく追加する会社はありませんでした。');
});
$('f-cancel').onclick = () => $('edit').close();
$('b-cancel').onclick = () => $('bulk').close();
$('add').onclick = () => openEdit(null);
$('f-del').onclick = () => {
  const id = editing;
  undo = { id, before: records[id] || null };
  $('edit').close();
  if (location.hash.startsWith('#c-')) location.hash = 'board';
  // 最初から入っている会社は「消した」という印を残さないと、次に開いたとき戻ってしまう
  id.startsWith('s-') ? save(id, { status: 'gone' }) : putBack(id, null);
  toast('消しました。「めくる」の「1つ戻す」で戻せます。');
};

// ===== 予定、面接の記録、ESの編集 =====
const shortId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
let target = null; // 編集中のもの {id: 会社かESのid, item: 予定か記録のid}
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
// 一覧の中の1件を差し替える。なければ足す
const put = (list, item) => (list.some(x => x.id === item.id) ? list.map(x => (x.id === item.id ? item : x)) : [...list, item]);

function openEvent(id, item) {
  const e = find(id).events.find(x => x.id === item) || {};
  target = { id, item };
  $('event-title').textContent = `${find(id).name}の予定`;
  $('v-title').value = e.title || ''; $('v-date').value = e.date || ''; $('v-time').value = e.time || '';
  $('v-del').hidden = !item; $('v-err').hidden = true;
  $('event').showModal();
}
$('event-form').addEventListener('submit', e => {
  e.preventDefault();
  const title = $('v-title').value.trim(), date = $('v-date').value;
  if (!title || !isDate(date)) { $('v-err').hidden = false; return; }
  const events = find(target.id).events, old = events.find(x => x.id === target.item);
  $('event').close();
  save(target.id, { events: put(events, { id: target.item || shortId(), date, time: $('v-time').value, title, done: old ? old.done : false }) });
});
$('v-del').onclick = () => { $('event').close(); save(target.id, { events: find(target.id).events.filter(x => x.id !== target.item) }); };

const TEMPLATE = '【聞かれたこと】\n・\n\n【答えたこと】\n・\n\n【相手の反応・会社の雰囲気】\n・\n\n【次に直すこと】\n・';
function openMemo(id, item) {
  const n = find(id).notes.find(x => x.id === item) || { date: iso(new Date()), text: TEMPLATE };
  target = { id, item };
  $('m-title').value = n.title || ''; $('m-date').value = n.date || ''; $('m-text').value = n.text || '';
  $('m-del').hidden = !item;
  $('memo').showModal();
}
$('memo-form').addEventListener('submit', e => {
  e.preventDefault();
  $('memo').close();
  save(target.id, { notes: put(find(target.id).notes, { id: target.item || shortId(), title: $('m-title').value.trim(), date: $('m-date').value, text: $('m-text').value.trim() }) });
});
$('m-del').onclick = () => { $('memo').close(); save(target.id, { notes: find(target.id).notes.filter(x => x.id !== target.item) }); };

function openSheet(id, start = {}) {
  const s = id ? { ...records[id] } : { q: '', a: '', limit: 0, company: '', ...start };
  target = { id };
  $('e-company').innerHTML = '<option value="">共通（会社を決めない）</option>' + companies().filter(c => c.status === 'like' || c.id === s.company).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  $('e-q').value = s.q; $('e-a').value = s.a; $('e-limit').value = s.limit || ''; $('e-company').value = s.company;
  $('e-del').hidden = !id;
  showCount();
  $('sheet').showModal();
}
function showCount() {
  const n = count($('e-a').value), max = Number($('e-limit').value) || 0;
  $('e-count').textContent = max ? (n > max ? `${n}字。${n - max}字オーバーです` : `${n} / ${max}字（${Math.round(n / max * 100)}%、残り${max - n}字）`) : `${n}字`;
  $('e-count').classList.toggle('err', max > 0 && n > max);
}
$('e-a').oninput = $('e-limit').oninput = showCount;
$('sheet-form').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('e-q').value.trim(), text = $('e-a').value.trim();
  if (!q && !text) return toast('設問か回答を入れてください。');
  const limit = Math.min(5000, Math.max(0, Math.floor(Number($('e-limit').value) || 0)));
  $('sheet').close();
  try { await store.save(target.id || 'e-' + shortId(), { kind: 'es', q, a: text, limit, company: $('e-company').value, at: Date.now() }); }
  catch { toast('保存できませんでした。もう一度操作してください。'); }
});
$('e-del').onclick = () => { if (confirm('この回答を消しますか。元には戻せません。')) { $('sheet').close(); putBack(target.id, null); } };

// ===== 操作の受け口 =====
const actions = {
  like: () => decide('like'),
  pass: () => decide('pass'),
  later: () => { undo = null; save(deck()[0].id, { later: Date.now() }); },
  undo: () => { const u = undo; if (!u) return; undo = null; asking = null; putBack(u.id, u.before).then(() => render(true)); },
  next: () => { asking = null; render(true); },
  add: () => openEdit(null),
  bulk: () => $('bulk').showModal(),
  calendar: () => { download('jikulog-shimekiri.ics', 'text/calendar;charset=utf-8', makeCalendar(withDue())); toast('保存したファイルを開くと、カレンダーに入ります。'); },
  import: () => $('file').click(),
  export: () => {
    const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('');
    download(`jikulog-${day}.json`, 'application/json', makeBackup(records));
    try { localStorage.setItem(BACKUP_AT, Date.now()); } catch {}
    render(true);
    toast('記録をファイルに書き出しました。');
  },
  copy: async () => {
    try { await navigator.clipboard.writeText(axisText()); toast('コピーしました。'); }
    catch { toast('コピーできませんでした。'); }
  },
};
main.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !records) return;
  const d = b.dataset;
  if (d.do) actions[d.do]();
  else if (d.edit) openEdit(d.edit);
  else if (d.view) { boardView = d.view; render(true); }
  else if (d.month) { month = new Date(month.getFullYear(), month.getMonth() + Number(d.month), 1); render(true); }
  else if (d.rate) save(d.id, { rate: find(d.id).rate === Number(d.rate) ? 0 : Number(d.rate) }); // 同じ星をもう一度押すと消す
  else if (d.move) save(d.id, { stage: STAGES[d.move] });
  else if ('event' in d) openEvent(d.id, d.event);
  else if ('memo' in d) openMemo(d.id, d.memo);
  else if ('sheet' in d) openSheet(d.sheet, { company: d.company || '' });
  else if (d.dup) openSheet('', { ...records[d.dup], company: '' });
  else if (d.copy) navigator.clipboard.writeText(records[d.copy].a).then(() => toast('回答をコピーしました。'), () => toast('コピーできませんでした。'));
  else if (d.back) save(d.back, { status: 'deck', later: 0 });
  else if (d.ask) { asking = d.ask; location.hash = 'cards'; }
  else if (d.reason) {
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    save(asking, { reasons: [...main.querySelectorAll('[aria-pressed=true]')].map(x => x.dataset.reason) });
  }
});
main.addEventListener('change', e => {
  if (e.target.dataset.stage) save(e.target.dataset.stage, { stage: e.target.value });
  if (e.target.dataset.check) { const c = find(e.target.dataset.id); save(c.id, { events: c.events.map(x => (x.id === e.target.dataset.check ? { ...x, done: e.target.checked } : x)) }); }
  if (e.target.id === 'why' && asking) save(asking, { why: e.target.value.trim() });
});
main.addEventListener('input', e => { if (e.target.id === 'es-find') { query = e.target.value.trim(); $('es-list').innerHTML = sheetList(); } });
// PCでは、かんばんのカードを別の段階へドラッグできる
main.addEventListener('dragstart', e => { const card = e.target.closest?.('.mini'); if (card) e.dataTransfer.setData('text/plain', card.dataset.id); });
main.addEventListener('dragover', e => { if (e.target.closest?.('.lane')) e.preventDefault(); });
main.addEventListener('drop', e => {
  const lane = e.target.closest?.('.lane'), id = e.dataTransfer.getData('text/plain');
  if (lane && find(id)) { e.preventDefault(); save(id, { stage: lane.dataset.lane }); }
});
addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return; // Alt+← は、ブラウザの「戻る」
  if (!$('card') || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') decide('like');
  if (e.key === 'ArrowLeft') decide('pass');
});
addEventListener('hashchange', () => { render(true); scrollTo(0, 0); });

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
  if (d.open === 'bulk') { $('b-names').value = d.names; $('bulk').showModal(); }
}
async function start(saved) {
  draft = saved && saved.fields ? saved : null;
  let first = true;
  store = await openStore(
    all => { records = all; render(); if (first) { first = false; queueMicrotask(restore); } },
    text => { records ? toast(text) : main.innerHTML = `<p class="lead">${esc(text)}</p>`; });
  $('where').textContent = store.where;
}
hot?.ready ? hot.ready(start) : start(hot?.data);
}
