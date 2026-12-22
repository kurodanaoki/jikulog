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
  for (const id in records) if (!STARTER.some(c => c.id === id)) list.push({ ...records[id], id });
  return list.map(c => ({ ...c, reasons: Array.isArray(c.reasons) ? c.reasons : [] })).filter(c => c.status !== 'gone');
}
const find = id => companies().find(c => c.id === id);
// 自分で足した会社を先に、「あとで」にした会社を最後に出す
const deck = () => companies().filter(c => c.status === 'deck')
  .sort((a, b) => (a.later || 0) - (b.later || 0) || (a.id.startsWith('s-') - b.id.startsWith('s-')) || a.at - b.at);

async function save(id, change) {
  const { id: _, ...rec } = { ...find(id), ...change };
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
function viewBoard() {
  const like = companies().filter(c => c.status === 'like');
  const pass = companies().filter(c => c.status === 'pass').sort((a, b) => b.at - a.at);
  const done = c => c.stage === '終了' || c.stage === '内定';
  // 締切が近い順。締切なしはその後、終わったものは最後
  like.sort((a, b) => done(a) - done(b) || (a.due || '9999').localeCompare(b.due || '9999') || b.at - a.at);
  const soon = like.find(c => !done(c) && c.due && daysLeft(c.due) >= 0);
  const head = soon ? `次は${dateText(soon.due)}、${esc(soon.name)}` : like.length ? '締切を入れると近い順に並びます' : '気になる会社がまだありません';
  return `<section><h2 class="big">${head}</h2>
    ${soon ? `<p class="lead">${esc(soon.next || '次にやること')}（${dueText(soon.due)}）</p>` : ''}
    ${like.length ? '' : '<div class="row"><a class="btn" href="#cards">カードをめくる</a></div>'}
    <ul class="list">${like.map(c => `<li class="${done(c) ? 'done' : ''}">
      <div class="who"><strong>${esc(c.name)}</strong>
        <span>${c.due ? `${dateText(c.due)} ${esc(c.next)}` : esc(c.next) || '次にやることは未記入'}</span></div>
      ${c.due && !done(c) ? `<b class="days ${daysLeft(c.due) <= 3 ? 'near' : ''}">${dueText(c.due)}</b>` : ''}
      <select id="st-${esc(c.id)}" data-stage="${esc(c.id)}" aria-label="${esc(c.name)}の段階">${STAGES.map(s => `<option ${s === c.stage ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <button data-edit="${esc(c.id)}" aria-label="${esc(c.name)}を編集">編集</button>
      ${c.due && !done(c) ? `<a class="cal" href="${esc(googleCalendarUrl(c))}" target="_blank" rel="noopener" aria-label="${esc(c.name)}の締切をGoogleカレンダーに入れる">Googleカレンダーに入れる</a>` : ''}
      <button class="plain" data-ask="${esc(c.id)}" aria-label="${esc(c.name)}を選んだ理由">理由${c.reasons.length ? `：${c.reasons.map(esc).join('、')}` : 'を付ける'}</button>
    </li>`).join('')}</ul>
    ${withDue().length ? `<div class="row"><button data-do="calendar">締切をカレンダーに入れる（${withDue().length}件）</button></div>` : ''}
    ${pass.length ? `<details><summary>見送った会社（${pass.length}社）</summary><ul class="list">${pass.map(c => `<li>
      <div class="who"><strong>${esc(c.name)}</strong><span>${esc([c.reasons.join('、'), c.why].filter(Boolean).join('：')) || '理由は未記入'}</span></div>
      <button data-back="${esc(c.id)}" aria-label="${esc(c.name)}をカードに戻す">カードに戻す</button></li>`).join('')}</ul></details>` : ''}
  </section>`;
}

// カレンダーに入れるのは、進行中の会社の、今日以降の締切だけ
const withDue = () => companies().filter(c => c.status === 'like' && c.due && daysLeft(c.due) >= 0 && c.stage !== '終了' && c.stage !== '内定');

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
    <p>ファイルには、会社名、理由、メモがそのまま入ります。ほかの人に渡さないでください。</p>
    <h3>記録の扱い</h3>
    <p>${esc(store?.where || '')}</p>
    <p>ページの配信にCloudflare、文字の表示にGoogle Fontsを使っています。そのとき、IPアドレスなどの接続情報がそれぞれの会社に届きます。「Googleカレンダーに入れる」を押したときだけ、会社名と予定がGoogleに送られます。</p>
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
const route = () => ['cards', 'board', 'axis', 'data'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'cards';
let drawn = '';
function render(force) {
  if (!records || dragging) return;
  // 理由を書いている最中に描き直すと入力が消えるので、同じ会社なら触らない
  const key = route() === 'cards' && asking ? 'ask:' + asking + (find(asking)?.status || '') : '';
  if (!force && key && key === drawn) return;
  drawn = key;
  const focusId = document.activeElement?.id;
  const open = main.querySelector('details')?.open;
  main.innerHTML = { cards: viewCards, board: viewBoard, axis: viewAxis, data: viewData }[route()]();
  if (open && main.querySelector('details')) main.querySelector('details').open = true;
  if (focusId && main.contains($(focusId))) $(focusId).focus({ preventScroll: true });
  document.querySelectorAll('nav a').forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + route()));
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
const FIELDS = ['name', 'biz', 'place', 'url', 'stage', 'due', 'next', 'note'];
function openEdit(id) {
  if (!records) return;
  editing = id;
  const c = id ? find(id) : {};
  $('edit-title').textContent = id ? c.name : '会社を追加';
  FIELDS.forEach(f => { $('f-' + f).value = c[f] || (f === 'stage' ? STAGES[0] : ''); });
  $('f-track').hidden = !id; $('f-del').hidden = !id; $('f-err').hidden = true;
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
  // 最初から入っている会社は「消した」という印を残さないと、次に開いたとき戻ってしまう
  id.startsWith('s-') ? save(id, { status: 'gone' }) : putBack(id, null);
  toast('消しました。「めくる」の「1つ戻す」で戻せます。');
};
$('f-stage').innerHTML = STAGES.map(s => `<option>${s}</option>`).join('');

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
  else if (d.back) save(d.back, { status: 'deck', later: 0 });
  else if (d.ask) { asking = d.ask; location.hash = 'cards'; }
  else if (d.reason) {
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    save(asking, { reasons: [...main.querySelectorAll('[aria-pressed=true]')].map(x => x.dataset.reason) });
  }
});
main.addEventListener('change', e => {
  if (e.target.dataset.stage) save(e.target.dataset.stage, { stage: e.target.value });
  if (e.target.id === 'why' && asking) save(asking, { why: e.target.value.trim() });
});
addEventListener('keydown', e => {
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
