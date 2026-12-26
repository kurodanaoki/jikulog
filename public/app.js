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
const deck = () => companies().filter(c => c.status === 'deck')
  .sort((a, b) => (a.later || 0) - (b.later || 0) || given(a) - given(b) || (given(a) ? a.at - b.at : b.at - a.at));
// 全角と半角、大文字と小文字の違いを無くしてから比べる（「NTT」で「ＮＴＴ」も見つかる）
const norm = s => s.normalize('NFKC').toLowerCase();

// 保存の仕事をして、できたら true。できなければ知らせる
async function write(job) {
  try { await job(); return true; }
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
    rec.hist = [...past, rec.stage].slice(-20);
  }
  if (rec.stage !== '終了') delete rec.end;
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
  list: 'M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.010M4.500 12h.010M4.500 17.500h.010', board: 'M4 5h4.500v14H4zM10 5h4.500v9H10zM16 5h4v6h-4z',
  cal: 'M4.500 6h15v13.500h-15zM4.500 10.500h15M8.500 3.500V7M15.500 3.500V7', bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4', search: 'M11 5a6 6 0 1 1 0 12 6 6 0 0 1 0-12ZM15.500 15.500 20 20',
  copy: 'M8.500 8.500h11v11h-11zM15.500 8.500v-4h-11v11h4', edit: 'm5 19 .8-4L15.500 5.300l3.200 3.200L9 18.200z', star: 'm12 3.800 2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800Z',
};
const ico = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
// ロゴ画像の代わりに、会社名の頭文字を色つきの四角に入れる。同じ会社はいつも同じ色になる
const TILES = ['#2f6f9f', '#a3513d', '#3b7a57', '#6b5aa6', '#8a6a1f', '#3f6673', '#a04668', '#4d5b8c'];
const logo = (name, size = '') => {
  const bare = String(name).replace(/^(株式会社|合同会社|有限会社)\s*/, ''), n = [...bare].reduce((a, ch) => a * 31 + ch.codePointAt(0) >>> 0, 7);
  return `<span class="logo ${size}" style="background:${TILES[n % TILES.length]}" aria-hidden="true">${esc([...bare][0] || '')}</span>`;
};
const stageChip = (stage, text = stage) => `<span class="chip s${STAGES.indexOf(stage)}">${text}</span>`;
// どの段階まで進んだか。「終了」は、その前の段階で見る
const reached = c => Math.max(0, ...[...c.hist, c.stage].filter(s => s !== '終了').map(s => STAGES.indexOf(s)));
// 終わった会社は、どこで終わったかを書く
const overText = c => (c.end === '辞退した' ? '辞退' : ['応募前に終了', '応募前に終了', '書類で終了', '面接で終了', '内定後に終了'][reached(c)]);
const page = c => `#c-${esc(c.id.replace('-', '_'))}`;
const empty = (icon, title, text, more = '') => `<div class="box empty">${ico(icon)}<h2>${title}</h2><p>${text}</p>${more}</div>`;

// ===== さがす画面（カードをめくる） =====
function viewCards() {
  if (asking && find(asking)) return viewAsk(find(asking));
  asking = null;
  const list = deck();
  if (!list.length) return empty('work', '全部の会社を見終わりました', '気になる会社を足すと、ここに並びます。', `<div class="row"><button class="btn main" data-do="add">会社を追加</button><button class="btn" data-do="bulk">まとめて追加</button><button class="btn" data-do="undo" ${undo ? '' : 'hidden'}>1つ戻す</button></div>`);
  const c = list[0];
  return `<div class="count-row"><span class="sub">残り${list.length}社</span><button class="link" data-do="bulk">${ico('plus')}まとめて追加</button></div>
  <div class="stack" data-left="${Math.min(list.length - 1, 2)}">
    <article class="card" id="card" tabindex="0" aria-label="${esc(c.name)}のカード。右矢印で気になる、左矢印で見送り">
      <span class="stamp yes" aria-hidden="true">気になる</span><span class="stamp no" aria-hidden="true">見送り</span>
      ${logo(c.name, 'big')}
      <h2>${esc(c.name)}</h2>
      ${c.field ? `<span class="chip kind">${esc(c.field)}</span>` : ''}
      <dl class="facts">
        <div>${ico('work')}<dt>事業内容</dt><dd>${esc(c.biz) || 'まだ書かれていません'}</dd></div>
        <div>${ico('pin')}<dt>勤務地</dt><dd>${esc(c.place) || 'まだ書かれていません'}</dd></div>
        ${c.note ? `<div>${ico('memo')}<dt>メモ</dt><dd class="note">${esc(c.note)}</dd></div>` : ''}
      </dl>
      ${fixUrl(c.url) ? `<a class="link" href="${esc(fixUrl(c.url))}" target="_blank" rel="noopener">公式サイト${ico('out')}</a>` : ''}
    </article></div>
  <div class="choose"><button data-do="pass"><i>${ico('x')}</i>見送り</button><button data-do="later" ${list.length > 1 ? '' : 'disabled'}><i>${ico('later')}</i>あとで</button><button data-do="like"><i>${ico('heart')}</i>気になる</button></div>
  <div class="count-row" style="justify-content:center"><button class="link" data-do="undo" ${undo ? '' : 'disabled'}>${ico('undo')}1つ戻す</button></div>`;
}

// 決めた直後に理由を聞く画面
function viewAsk(c) {
  const like = c.status === 'like';
  return `<section class="ask box pad ${like ? 'like' : 'pass'}">
    <div class="ask-top">${logo(c.name)}<div><strong>${esc(c.name)}</strong><p class="sub">「${like ? '気になる' : '見送り'}」にしました</p></div></div>
    <h2>${like ? 'どこが気になりましたか？' : 'どこが合いませんでしたか？'}</h2>
    <div class="chips">${REASONS.map(r => `<button data-reason="${r}" aria-pressed="${c.reasons.includes(r)}">${r}</button>`).join('')}</div>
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
let boardView = 'list'; // list=締切が近い順 / kanban=段階ごと
let only = '';          // 一覧を1つの段階に絞る。空なら全部
const stars = c => `<span class="rate" role="group" aria-label="志望度">${[1, 2, 3, 4, 5].map(n => `<button class="${n <= (c.rate || 0) ? 'on' : ''}" data-rate="${n}" data-id="${esc(c.id)}" aria-label="志望度${n}" aria-pressed="${n === c.rate}">${ico('star')}</button>`).join('')}</span>`;
const whenText = e => (e.date ? dateText(e.date) + (e.time ? ` ${e.time}` : '') : '日程未定');
const badge = e => !e.date ? '' : `<b class="days ${daysLeft(e.date) <= 3 ? 'near' : ''}">${leftText(e)}</b>`;

// 通過率。結果を待っている会社と、結果が出る前に辞退した会社は、分母に入れない
function progress() {
  const like = companies().filter(c => c.status === 'like');
  const at = n => like.filter(c => reached(c) >= n);
  const applied = at(2), passed = at(3), offers = at(4);
  const decided = applied.filter(c => passed.includes(c) || (isOver(c) && c.end !== '辞退した')).length;
  return { applied: applied.length, passed: passed.length, offers: offers.length, rate: decided ? Math.round(passed.length / decided * 100) : null };
}

function viewBoard() {
  const like = companies().filter(c => c.status === 'like');
  const pass = companies().filter(c => c.status === 'pass').sort((x, y) => y.at - x.at);
  const p = progress(), at = c => c.stage || STAGES[0], inStage = s => like.filter(c => at(c) === s);
  if (only && !inStage(only).length) only = '';
  const passed = pass.length ? `<details><summary>見送った会社（${pass.length}社）</summary><ul class="box list" style="margin-top:0">${pass.map(c => `<li class="passed">${logo(c.name)}
      <div><strong>${esc(c.name)}</strong><span class="sub">${esc([c.reasons.join('、'), c.why].filter(Boolean).join('：')) || '理由は未記入'}</span></div>
      <button class="link" data-back="${esc(c.id)}" aria-label="${esc(c.name)}をカードに戻す">戻す</button></li>`).join('')}</ul></details>` : '';
  if (!like.length) return empty('heart', '選考中の会社はまだありません', '「さがす」で気になる会社を選ぶと、ここで締切と選考の状況を管理できます。', '<div class="row"><a class="btn main" href="#cards">会社をさがす</a><button class="btn" data-do="add">会社を追加</button></div>') + passed;
  return `<div class="box stats" style="margin-top:0"><div><b>${p.applied}</b>応募</div><div><b>${p.passed}</b>書類通過</div><div><b>${p.offers}</b>内定</div><div><b>${p.rate === null ? '−' : p.rate + '<small>%</small>'}</b>書類通過率</div></div>
    ${like.length >= 5 || word ? `<div class="finder"><div class="search">${ico('search')}<input id="co-find" type="search" value="${esc(word)}" autocomplete="off" aria-label="会社名、業界、勤務地で探す" placeholder="会社を探す"></div>
      <select id="co-sort" aria-label="並べ替え">${Object.entries(SORTS).map(([k, [t]]) => `<option value="${k}" ${k === sortBy ? 'selected' : ''}>${t}</option>`).join('')}</select></div>` : ''}
    <div class="tools"><div class="filter" role="group" aria-label="段階で絞る">${boardView === 'list' ? `<button data-only="" aria-pressed="${!only}">すべて ${like.length}</button>${STAGES.filter(s => inStage(s).length).map(s => `<button data-only="${s}" aria-pressed="${only === s}">${s} ${inStage(s).length}</button>`).join('')}` : ''}</div>
      <div class="seg" role="group" aria-label="並べ方"><button data-view="list" aria-pressed="${boardView === 'list'}" aria-label="一覧">${ico('list')}</button><button data-view="kanban" aria-pressed="${boardView === 'kanban'}" aria-label="段階ごと">${ico('board')}</button></div></div>
    <div id="co-list">${boardList()}</div>${passed}`;
}
// 並べ替え。どれを選んでも、終わった会社は後ろに置く
let word = '', sortBy = 'due';
const nothing = '<div class="box hintbox">見つかりませんでした。<br><button class="link" data-do="unsearch">検索をやめる</button></div>';
const dueKey = c => { const e = comingUp(c); return e ? order(e) : '99999'; };
const byDue = (x, y) => dueKey(x).localeCompare(dueKey(y)) || (y.rate || 0) - (x.rate || 0) || y.at - x.at;
const pointOf = c => scoreOf(c.scores, weights(), REASONS).point ?? -1;
const SORTS = { due: ['締切が近い順', byDue], rate: ['志望度の高い順', (x, y) => (y.rate || 0) - (x.rate || 0) || byDue(x, y)], point: ['点数の高い順', (x, y) => pointOf(y) - pointOf(x) || byDue(x, y)], add: ['新しい順', (x, y) => y.at - x.at] };
function boardList() {
  const like = companies().filter(c => c.status === 'like' && norm([c.name, c.field, c.place, c.biz, c.note].join(' ')).includes(norm(word)));
  if (!like.length) return nothing;
  like.sort((x, y) => isOver(x) - isOver(y) || SORTS[sortBy][1](x, y));
  const at = c => c.stage || STAGES[0], inStage = s => like.filter(c => at(c) === s);
  const row = c => { const e = comingUp(c), point = sortBy === 'point' ? pointOf(c) : -1; return `<li class="${isOver(c) ? 'done' : ''}"><a class="who" href="${page(c)}">${logo(c.name)}<strong>${esc(c.name)}</strong>
      <span class="under">${isOver(c) ? stageChip('終了', overText(c)) : stageChip(at(c))}${c.rate ? `<span class="score" aria-label="志望度${c.rate}">${ico('star')}${c.rate}</span>` : ''}${point >= 0 ? `<b class="days">${point}点</b>` : ''}${e ? `<span>${whenText(e)} ${esc(e.title)}</span>${badge(e)}` : ''}</span>${ico('next')}</a></li>`; };
  const mini = i => c => { const e = comingUp(c); return `<article class="mini" draggable="true" data-id="${esc(c.id)}"><a href="${page(c)}">${logo(c.name, 'mini-logo')}${esc(c.name)}</a>${e ? `<p>${whenText(e)} ${esc(e.title)}</p>` : ''}
          <div class="moves"><button data-move="${i - 1}" data-id="${esc(c.id)}" ${i ? '' : 'disabled'} aria-label="${esc(c.name)}を前の段階へ">${ico('back')}</button>${e ? badge(e) : ''}<button data-move="${i + 1}" data-id="${esc(c.id)}" ${i < STAGES.length - 1 ? '' : 'disabled'} aria-label="${esc(c.name)}を次の段階へ">${ico('next')}</button></div></article>`; };
  return `${boardView === 'kanban' ? `<div class="kanban">${STAGES.map((s, i) => `<section class="lane" data-lane="${s}"><h2>${stageChip(s)}<span>${inStage(s).length}</span></h2><div class="lane-in">${inStage(s).map(mini(i)).join('') || '<p class="none">なし</p>'}</div></section>`).join('')}</div>`
    : `<ul class="box list">${like.filter(c => !only || at(c) === only).map(row).join('') || '<li class="hintbox">この段階には、ありません。</li>'}</ul>`}`;
}

// ===== 会社ごとの画面 =====
let tab = 'plan'; // 会社のページで開いているタブ
const eventRow = (e, c, showName) => `<li class="${e.done ? 'done' : ''}">
    <label class="check"><input type="checkbox" data-check="${esc(e.id)}" data-id="${esc(c.id)}" ${e.done ? 'checked' : ''} aria-label="${esc(e.title)}を済みにする"></label>
    <button class="ev" data-event="${esc(e.id)}" data-id="${esc(c.id)}"><strong>${esc(e.title)}</strong><span>${showName ? `${e.time ? e.time + '　' : ''}${esc(c.name)}` : whenText(e)}</span></button>
    ${e.done || showName ? '' : badge(e)}
    ${e.date ? `<a class="cal" href="${esc(googleCalendarUrl({ name: c.name, next: e.title, due: e.date, time: e.time }))}" target="_blank" rel="noopener" aria-label="${esc(e.title)}をGoogleカレンダーに入れる">${ico('cal')}</a>` : ''}</li>`;
const web = (url, text) => (fixUrl(url) ? `<a class="btn" href="${esc(fixUrl(url))}" target="_blank" rel="noopener">${text}${ico('out')}</a>` : '');
function viewCompany(c) {
  const es = sheets().filter(s => s.company === c.id), stage = c.stage || STAGES[0], over = isOver(c), now = over ? reached(c) : STAGES.indexOf(stage);
  const add = (attrs, text) => `<div class="row"><button class="btn wide" ${attrs}>${ico('plus')}${text}</button></div>`;
  const body = {
    plan: () => (c.events.length ? `<ul class="box events">${c.events.map(e => eventRow(e, c)).join('')}</ul>` : '<div class="box hintbox">ESの締切や面接の日を入れると、近い順にお知らせします。</div>') + add(`data-event="" data-id="${esc(c.id)}"`, '予定を追加'),
    memo: () => (c.notes.map(m => `<div class="box"><button class="memo" data-memo="${esc(m.id)}" data-id="${esc(c.id)}"><strong>${esc(m.title) || '無題'}</strong>${m.date ? `<small>${dateText(m.date)}</small>` : ''}<p>${esc(m.text)}</p></button></div>`).join('') || '<div class="box hintbox">面接で聞かれたことを残しておくと、次の面接の前に見返せます。</div>') + add(`data-memo="" data-id="${esc(c.id)}"`, '面接・説明会の記録を追加'),
    es: () => (es.map(sheetCard).join('') || '<div class="box hintbox">この会社のESは、まだありません。</div>') + add(`data-sheet="" data-company="${esc(c.id)}"`, 'ESを書く'),
    info: () => `<div class="box pad"><dl class="facts" style="margin:0;padding:0;border:0">${c.field ? `<div>${ico('board')}<dt>業界</dt><dd>${esc(c.field)}</dd></div>` : ''}<div>${ico('work')}<dt>事業内容</dt><dd>${esc(c.biz) || 'まだ書かれていません'}</dd></div><div>${ico('pin')}<dt>勤務地</dt><dd>${esc(c.place) || 'まだ書かれていません'}</dd></div>
      <div>${ico('heart')}<dt>選んだ理由</dt><dd>${esc([c.reasons.join('、'), c.why].filter(Boolean).join('：')) || 'まだ付けていません'}</dd></div>${c.note ? `<div>${ico('memo')}<dt>メモ</dt><dd class="note">${esc(c.note)}</dd></div>` : ''}</dl></div>
      <div class="row"><button class="btn" data-edit="${esc(c.id)}">情報を編集</button><button class="btn" data-ask="${esc(c.id)}">理由を${c.reasons.length ? '直す' : '付ける'}</button>${c.status === 'like' && !over ? `<button class="btn" data-grade="${esc(c.id)}">軸ごとに点を付ける</button>` : ''}</div>`,
  };
  const tabs = [['plan', '予定', c.events.filter(e => !e.done).length], ['memo', '面接記録', c.notes.length], ['es', 'ES', es.length], ['info', '会社情報', 0]];
  return `<section class="company"><div class="crumb"><a class="link" href="#board">${ico('back')}選考</a><button class="icon" data-edit="${esc(c.id)}" aria-label="会社の情報を編集">${ico('edit')}</button></div>
    <div class="box" style="margin-top:0"><div class="pad"><div class="co">${logo(c.name, 'big')}<div><h2>${esc(c.name)}</h2>${stars(c)}</div></div>
      ${c.url || c.mypage ? `<div class="row">${web(c.url, '採用ページ')}${web(c.mypage, 'マイページ')}</div>` : ''}</div>
      <div class="steps" role="group" aria-label="選考の段階">${STAGES.slice(0, 5).map((s, i) => `<button class="${i < now ? 'past' : i === now ? (over ? 'past' : 'now') : ''}" data-move="${i}" data-id="${esc(c.id)}" aria-pressed="${s === stage}"><i>${i < now || (over && i === now) ? ico('check') : ''}</i>${s === '書類提出済み' ? '書類提出' : s}</button>`).join('')}</div>
      <div class="over">${over ? `<span>選考は終了</span><span class="seg" role="group" aria-label="終わり方">${ENDS.map(t => `<button data-end="${t}" data-id="${esc(c.id)}" aria-pressed="${c.end === t}">${t}</button>`).join('')}</span>` : `<span>段階を押すと変わります</span><button class="link" data-move="5" data-id="${esc(c.id)}">選考を終了</button>`}</div></div>
    <div class="tabs" role="tablist">${tabs.map(([k, name, m]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${name}${m ? `<small>${m}</small>` : ''}</button>`).join('')}</div>
    <div role="tabpanel">${body[tab]()}</div>
  </section>`;
}

// ===== 予定の画面 =====
let month = null; // 表示中の月の1日
let day = '';     // カレンダーで選んでいる日
const iso = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
const weekday = key => { const [y, m, d] = key.split('-').map(Number); return '日月火水木金土'[new Date(y, m - 1, d).getDay()]; };
function viewPlan() {
  const now = new Date();
  month = month || new Date(now.getFullYear(), now.getMonth(), 1);
  const all = agenda(), left = all.filter(e => !e.done);
  const open = undecided();
  const late = left.filter(isLate), soon = left.filter(e => !isLate(e));
  const first = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
  const weeks = Math.ceil((month.getDay() + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i), key = iso(d), list = all.filter(e => e.date === key);
    // 中の1件ずつは小さくて押しにくいので、日付のマス全体を押せるようにし、その日の予定を下に出す
    const [open, close] = list.length ? [`button data-day="${key}" aria-pressed="${day === key}" aria-label="${dateText(key)} ${list.map(e => esc(`${e.c.name} ${e.title}`)).join('、')}"`, 'button'] : ['div', 'div'];
    return `<${open} class="cell ${d.getMonth() === month.getMonth() ? '' : 'out'} ${key === iso(now) ? 'today' : ''}"><span>${d.getDate()}</span>${list.slice(0, 2).map(e => `<i class="s${STAGES.indexOf(e.c.stage)} ${e.done ? 'done' : ''}">${esc(e.c.name)}</i>`).join('')}${list.length > 2 ? `<small>ほか${list.length - 2}</small>` : ''}</${close}>`;
  }).join('');
  // 同じ日の予定をまとめ、日付を見出しにする
  const byDay = list => [...new Set(list.map(e => e.date))].map(d => `<h3 class="date"><b>${dateText(d)}（${weekday(d)}）</b>${dueText(d)}</h3><ul class="box events">${list.filter(e => e.date === d).map(e => eventRow(e, e.c, true)).join('')}</ul>`).join('');
  return `<section><div class="box" style="margin-top:0"><div class="month"><button class="icon" data-month="-1" aria-label="前の月">${ico('back')}</button><h2>${month.getFullYear()}年${month.getMonth() + 1}月</h2><button class="icon" data-month="1" aria-label="次の月">${ico('next')}</button></div>
    <div class="grid">${[...'日月火水木金土'].map(w => `<b>${w}</b>`).join('')}${cells}</div></div>
    ${byDay(all.filter(e => e.date === day))}
    ${late.length ? `<div class="head"><h2 class="near">過ぎている予定</h2></div>${byDay(late)}` : ''}
    <div class="head"><h2>これからの予定</h2>${soon.length ? `<button class="link" data-do="calendar">${ico('cal')}カレンダーに書き出す</button>` : ''}</div>
    ${soon.length ? byDay(soon) : '<div class="box hintbox">選考中の会社のページから、締切や面接の日を追加できます。</div>'}
    ${open.length ? `<div class="head"><h2>日程が決まっていない予定</h2></div><ul class="box events" style="margin-top:0">${open.map(e => eventRow(e, e.c, true)).join('')}</ul>` : ''}
  </section>`;
}

// ===== ESの画面 =====
let query = '';
const count = s => [...s.replace(/\r?\n/g, '')].length; // 改行は数えない。絵文字なども1文字と数える
const sheetCard = s => { const n = count(s.a), co = s.company && find(s.company), over = s.limit && n > s.limit; return `<article class="box es"><button data-sheet="${esc(s.id)}"><span class="es-co">${co ? logo(co.name, 'mini-logo') + esc(co.name) : `<span class="chip">${s.company ? '削除した会社' : '共通'}</span>`}</span><strong>${esc(s.q) || '設問は未記入'}</strong>
    <p>${esc(s.a)}</p></button>
    <div class="es-foot">${s.limit ? `<div class="meter"><i class="${over ? 'overrun' : ''}" style="width:${Math.min(100, n / s.limit * 100)}%"></i></div>` : '<div class="meter" style="visibility:hidden"></div>'}<span class="${over ? 'err' : ''}">${n}${s.limit ? ` / ${s.limit}` : ''}字${over ? '（超過）' : ''}</span>
      <button class="link" data-dup="${esc(s.id)}">複製</button><button class="icon" data-copy="${esc(s.id)}" aria-label="回答をコピー">${ico('copy')}</button></div></article>`; };
function sheetList() {
  const list = sheets().filter(s => norm([s.q, s.a, find(s.company)?.name].join(' ')).includes(norm(query)));
  return list.map(sheetCard).join('') || (query ? nothing : empty('memo', 'ESはまだありません', 'よく聞かれる設問から書いておくと、ほかの会社でも使い回せます。'));
}
const viewSheets = () => `<section><div class="head" style="margin-top:0"><h2>エントリーシート</h2><button class="btn main" data-sheet="">${ico('plus')}書く</button></div>
    ${sheets().length > 1 || query ? `<div class="search">${ico('search')}<input id="es-find" type="search" value="${esc(query)}" autocomplete="off" aria-label="設問、回答、会社名で探す" placeholder="設問、回答、会社名で探す"></div>` : ''}
    <div id="es-list">${sheetList()}</div>${askedList()}</section>`;
// 面接の記録から「聞かれたこと」だけを集める。次の面接の前に、まとめて見返せるように
function askedList() {
  const list = companies().filter(c => c.status === 'like').flatMap(c => c.notes.flatMap(m => askedIn(m.text).map(q => ({ q, c, m })))).sort((x, y) => (y.m.date || '').localeCompare(x.m.date || ''));
  return list.length ? `<div class="head"><h2>面接で聞かれたこと</h2><small>${list.length}問</small></div><ul class="box list asked" style="margin-top:0">${list.map(({ q, c, m }) => `<li><button data-memo="${esc(m.id)}" data-id="${esc(c.id)}"><strong>${esc(q)}</strong><span class="sub">${esc(c.name)}${m.title ? `　${esc(m.title)}` : ''}</span></button></li>`).join('')}</ul>` : '';
}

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
  const n = Object.keys(records).length, before = store?.before?.(), at = before && new Date(before.at);
  return `<section class="text"><div class="head" style="margin-top:0"><h2>記録と設定</h2></div>
    ${store?.broken?.() ? `<div class="box pad"><h3 class="near">読めなかった記録</h3><p>前の記録がこわれていて、開けませんでした。中の文章は読めることがあるので、消さずに残してあります。書き出しておいたファイルがあれば、下の「読み込む」で元に戻せます。</p>
      <div class="row"><button class="btn" data-do="savebroken">中身をファイルに出す</button><button class="btn" data-do="dropbroken">消す</button></div></div>` : ''}
    <div class="box pad"><h3>バックアップ</h3><p>${n ? lastBackup() + '。' : '記録はまだありません。'}記録はこのブラウザの中だけにあります。週に1回ほど書き出しておくと、機種変更や履歴の削除があっても元に戻せます。</p>
      <p>iPhoneのSafariでは、しばらく開かないと記録が消えることがあります。ホーム画面に追加して使うか、ときどき書き出してください。</p>
      <div class="row"><button class="btn main" data-do="export" ${n ? '' : 'disabled'}>書き出す</button><button class="btn" data-do="import">読み込む</button></div>
      ${at ? `<button class="link" data-do="before">${ico('undo')}${at.getMonth() + 1}月${at.getDate()}日 ${at.toTimeString().slice(0, 5)}の記録に戻す</button>` : ''}</div>
    <div class="box pad"><h3>別の端末に移すとき</h3>
      <p>書き出したファイルを自分宛てにメールやクラウドで送り、移したい端末で「読み込む」から選びます。読み込んだ会社は上書きされ、ファイルにない会社はそのまま残ります。</p>
      <p>ファイルには、会社名、理由、面接の記録、ESがそのまま入ります。ほかの人に渡さないでください。</p></div>
    <div class="box pad"><h3>記録の扱い</h3><p>${esc(store?.where || '')}</p>
      <p>ページの配信にGitHub PagesまたはCloudflareを使っています。そのとき、IPアドレスなどの接続情報がその会社に届きます。予定のカレンダーのしるしを押したときだけ、会社名と予定がGoogleに送られます。</p></div>
    <div class="box pad"><h3>会社の情報について</h3>
      <p>最初から入っている会社は、公開されている会社概要を2026年12月22日に確認し、短くまとめたものです。各社とは関係のない個人が作っています。応募の前に、必ず公式サイトを見てください。</p>
      ${/^https:\/\//.test(CONTACT_URL) ? `<div class="row"><a class="btn" href="${esc(CONTACT_URL)}" target="_blank" rel="noopener">問い合わせ</a></div>` : ''}</div>
  </section>`;
}
$('file').onchange = async () => {
  const file = $('file').files[0];
  $('file').value = ''; // 同じファイルをもう一度選べるように
  if (!file) return;
  let text, got;
  try { text = await file.text(); } catch { return toast('ファイルを開けませんでした。端末の中に保存してから、もう一度選んでください。'); }
  try { got = readBackup(text, STAGES, REASONS); } catch (e) { return toast(e.message); }
  const n = Object.keys(got).length, over = Object.keys(got).filter(id => records[id]).length;
  if (over && !confirm(`${n}件を読み込みます。そのうち${over}件は、今の記録がファイルの内容で上書きされます。よろしいですか。`)) return;
  if (!await write(() => { store.keepBefore?.(); return store.saveAll(got); })) return;
  undo = null; asking = null; render(true);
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
const axisTabs = now => `<div class="seg two-seg">${[['axis', 'わたしの軸'], ['compare', '会社くらべ']].map(([k, t]) => `<a href="#${k}" ${k === now ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</div>`;

// ===== 会社くらべ =====
// 軸ごとに重みを決め、会社に1〜5点を付けると、点数の順に並ぶ。計算は compare.js
let grading = null; // 点を付けている会社のid
let held = null;    // 点を付け始めたときの並び順。1つ押すたびに行が動くと、続けて付けられないので止めておく
const saveWeights = w => { grading = held = null; return write(() => store.save('w-axis', { kind: 'axis', weights: w })); };
const ranking = () => rankCompanies(companies().filter(c => c.status === 'like' && !isOver(c)), weights(), REASONS).map((x, i) => ({ ...x, nth: i + 1 }));
// 点を付け終えたら並べ直し、動いたときは新しい順位を知らせる
function endGrading() {
  const id = grading, old = held.indexOf(id) + 1;
  grading = held = null; render(true);
  main.querySelector(`[data-open="${CSS.escape(id)}"]`)?.closest('.rank').scrollIntoView({ block: 'nearest' });
  const now = ranking().find(x => x.c.id === id);
  if (now && now.nth !== old) toast(`${now.c.name}は${now.nth}位になりました。`);
}
function viewCompare() {
  const like = companies().filter(c => c.status === 'like' && !isOver(c));
  if (!like.length) return `<section>${axisTabs('compare')}${empty('star', 'くらべる会社がまだありません', '「さがす」で気になる会社を選ぶと、軸ごとに点を付けてくらべられます。', '<div class="row"><a class="btn main" href="#cards">会社をさがす</a></div>')}</section>`;
  const w = weights(), ranked = ranking();
  if (grading) { held ||= ranked.map(x => x.c.id); ranked.sort((x, y) => held.indexOf(x.c.id) - held.indexOf(y.c.id)); }
  const used = REASONS.filter(a => weightOf(w, a) > 0), scored = ranked.filter(x => x.s.point !== null);
  const reasons = countReasons(companies()).some(r => r.like + r.pass >= 2);
  const item = ({ c, s, nth }) => `<li class="rank ${grading === c.id ? 'open' : ''}"><button data-open="${esc(c.id)}" aria-expanded="${grading === c.id}">
      <i class="nth">${s.point === null ? '−' : nth}</i>${logo(c.name)}<span><strong>${esc(c.name)}</strong><span class="sub">${s.lack.length ? `<b class="err">必須の「${s.lack.join('」「')}」が低め</b>` : s.done < s.all ? (s.done ? `${s.all}軸のうち${s.done}軸に点を付けた` : '押して点を付ける') : stageChip(c.stage || STAGES[0])}</span></span>
      <b class="point">${s.point === null ? '' : `${s.point}<small>点</small>`}</b></button>
      ${grading === c.id ? `<div class="grades">${used.map(a => `<div role="group" aria-label="${a}"><span>${a}${weightOf(w, a) > 1 ? `<small>${WEIGHTS[weightOf(w, a)]}</small>` : ''}</span><span class="five">${[1, 2, 3, 4, 5].map(n => `<button data-score="${a}" data-v="${n}" data-id="${esc(c.id)}" aria-pressed="${c.scores[a] === n}" aria-label="${n}点">${n}</button>`).join('')}</span></div>`).join('')}<p class="sub">1は合わない、3はふつう、5はとても合う。同じ数字をもう一度押すと消えます。</p><a class="link" href="${page(c)}">会社のページを見る</a></div>` : ''}</li>`;
  return `<section>${axisTabs('compare')}
    <ul class="box list" style="margin-top:12px">${ranked.map(item).join('')}</ul>
    ${scored.length > 1 ? `<div class="head"><h2>軸ごとの点数</h2></div><div class="box matrix" tabindex="0" role="region" aria-label="軸ごとの点数の表"><table><thead><tr><td></td>${scored.map(({ c }) => `<th scope="col">${logo(c.name, 'mini-logo')}<span>${esc(c.name)}</span></th>`).join('')}</tr></thead>
      <tbody>${used.map(a => `<tr><th scope="row">${a}</th>${scored.map(({ c }) => `<td><b class="g${c.scores[a] || 0}">${c.scores[a] || '−'}</b></td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    <div class="head"><h2>軸の重み</h2>${reasons ? '<button class="link" data-do="suggest">選んだ理由から決める</button>' : ''}</div>
    <div class="box weights" style="margin-top:0">${REASONS.map(a => `<div role="group" aria-label="${a}の重み"><span>${a}</span><span class="seg">${WEIGHTS.map((t, i) => `<button data-weight="${a}" data-v="${i}" aria-pressed="${weightOf(w, a) === i}">${t}</button>`).join('')}</span></div>`).join('')}</div>
    <p class="sub" style="margin-top:10px">「重視」は2倍、「必須」は3倍で数えます。必須の軸が2点以下の会社は、合計が高くても後ろに並びます。点数は迷ったときの目安です。</p>
  </section>`;
}
function viewAxis() {
  const judged = companies().filter(c => (c.status === 'like' || c.status === 'pass') && c.reasons.length);
  const rows = countReasons(judged).sort((a, b) => (b.like + b.pass) - (a.like + a.pass));
  const max = Math.max(1, ...rows.flatMap(r => [r.like, r.pass]));
  const words = companies().filter(c => c.why && (c.status === 'like' || c.status === 'pass'));
  if (!judged.length && !words.length) return axisTabs('axis') + empty('heart', 'まだ軸は見えていません', '会社を「気になる」「見送り」に分けて理由を残すと、自分が何で選んでいるかがここにまとまります。', '<div class="row"><a class="btn main" href="#cards">会社をさがす</a></div>');
  return `<section>${axisTabs('axis')}<div class="box pad"><p class="sub">あなたの就活の軸</p><h2 class="answer">${axisSentence(rows, judged.length)}</h2>
      <p class="sub">${judged.length < 5 ? `理由を付けた会社は${judged.length}社です。5社くらいまでは目安として見てください。` : `理由を付けた${judged.length}社の集計です。`}</p></div>
    <div class="box pad"><div class="legend"><span>見送った理由</span><span></span><span>気になった理由</span></div>
    ${rows.map(r => `<div class="bar"><span class="l"><i style="width:${r.pass / max * 80}%"></i><b>${r.pass}</b></span><span class="n">${r.name}</span><span class="r"><i style="width:${r.like / max * 80}%"></i><b>${r.like}</b></span></div>`).join('')}</div>
    <div class="row"><button class="btn wide" data-do="copy">${ico('copy')}ESの下書き用にコピー</button></div>
    ${words.length ? `<div class="head"><h2>自分の言葉</h2></div><ul class="box list words" style="margin-top:0">${words.map(c => `<li><strong>${esc(c.name)}</strong><span class="chip ${c.status === 'like' ? 's2' : ''}">${c.status === 'like' ? '気になる' : '見送り'}</span><p>${esc(c.why)}</p></li>`).join('')}</ul>` : ''}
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
const VIEWS = { cards: viewCards, board: viewBoard, plan: viewPlan, es: viewSheets, axis: viewAxis, compare: viewCompare, data: viewData };
function route() {
  // 画面が決まっていなければ、選考中の会社がある人には選考を、まだの人にはカードを開く
  if (!VIEWS[location.hash.slice(1)] && !onCompany(location.hash)) {
    location.replace(companies().some(c => c.status === 'like' && !isOver(c)) ? '#board' : '#cards');
    here = location.hash;
  }
  const name = location.hash.slice(1);
  if (VIEWS[name]) return { name };
  return { name: 'board', c: find(name.slice(2).replace('_', '-')) };
}
// 今日と明日の予定、過ぎたのに済みになっていない予定は、どの画面を開いても最初に目に入るようにする
function notice() {
  const near = agenda().filter(e => !e.done && daysLeft(e.date) <= 1);
  near.sort((x, y) => isLate(x) - isLate(y) || (isLate(x) ? order(y).localeCompare(order(x)) : 0)); // これからのものを先に。過ぎたものは新しい順
  navigator.setAppBadge?.(near.length).catch(() => {}); // ホーム画面のアイコンに件数を出す（対応している端末だけ）
  $('due').textContent = near.length || ''; // 下のタブの「予定」に件数を付ける
  if (store?.broken?.()) return `<a class="notice" href="#data">${ico('bell')}<span>前の記録を読めませんでした</span><small>くわしく</small></a>`;
  const e = near[0];
  return e ? `<a class="notice" href="#plan">${ico('bell')}<span>${leftText(e)}${e.time ? ' ' + e.time : ''}　${esc(e.c.name)} ${esc(e.title)}</span>${near.length > 1 ? `<small>ほか${near.length - 1}件</small>` : ''}</a>` : '';
}
// 描き直すとボタンは作り直され、焦点が消える。同じボタンを探せるように、目印（data- の値など）を控えておく
function markOf(el) {
  if (!el || el === main || !main.contains(el)) return '';
  if (el.id) return '#' + el.id;
  return el.tagName + [...el.attributes].filter(a => /^data-|^href$/.test(a.name)).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
}
const focusOn = mark => { if (mark) (main.querySelector(mark) || main).focus({ preventScroll: true }); };
let drawn = '';
function render(force) {
  if (!records || dragging) return;
  // 理由を書いている最中に描き直すと入力が消えるので、同じ会社なら触らない
  const now = route();
  const key = now.name === 'cards' && asking ? 'ask:' + asking + (find(asking)?.status || '') : '';
  if (!force && key && key === drawn) return;
  drawn = key;
  const mark = markOf(document.activeElement);
  const open = main.querySelector('details')?.open;
  const side = main.querySelector('.kanban')?.scrollLeft, slid = main.querySelector('.filter')?.scrollLeft;
  const news = notice();
  main.innerHTML = (now.name === 'board' && !now.c || now.name === 'cards' && !asking ? news : '') + (now.c ? viewCompany(now.c) : VIEWS[now.name]());
  if (side && main.querySelector('.kanban')) main.querySelector('.kanban').scrollLeft = side;
  if (slid && main.querySelector('.filter')) main.querySelector('.filter').scrollLeft = slid;
  if (open && main.querySelector('details')) main.querySelector('details').open = true;
  focusOn(mark);
  document.querySelectorAll('nav a').forEach(a => {
    if (a.hash === '#' + (now.name === 'compare' ? 'axis' : now.name)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const card = $('card');
  if (card) enableSwipe(card);
}
// 短い知らせ。label と act を渡すと「元に戻す」などのボタンが付く。
// 窓が開いている間は、下の知らせが窓の後ろに隠れるので、窓の保存ボタンの上に出す
let toastTimer;
function toast(text, label, act) {
  const place = win ? win.box.querySelector('.err') : $('toast');
  place.textContent = text;
  if (label) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'link'; b.textContent = label;
    b.onclick = () => { place.textContent = ''; act(); };
    place.append(b);
  }
  if (win) return;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { place.textContent = ''; }, label ? 8000 : 4000);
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
function drafts() { try { return JSON.parse(localStorage.getItem(DRAFTS)) || {}; } catch { return {}; } }
function setDraft(key, draft) {
  const all = drafts();
  if (!draft && !all[key]) return true;
  if (draft) all[key] = draft; else delete all[key];
  try { localStorage.setItem(DRAFTS, JSON.stringify(all)); return true; } catch { return false; }
}
// 開いている窓の中身を控える。開いたときのままなら控えは要らない。控えられなければ false
function keepDraft() {
  if (!win) return true;
  clearTimeout(win.timer);
  const values = written(win.box), same = JSON.stringify(values) === win.first;
  return setDraft(win.key, same ? null : { values, was: win.was, at: Date.now() });
}
// name は窓のid、args は開く関数に渡した値。同じ所をもう一度開くと、書きかけが戻る
function openWin(name, args, values, now = '') {
  const box = $(name), key = [name, ...args].join('|'), kept = drafts()[key];
  fill(box, values);
  win = { box, key, now, was: kept ? kept.was : now, first: JSON.stringify(written(box)), opener: markOf(document.activeElement) };
  if (kept) fill(box, kept.values);
  box.querySelector('.kept').hidden = !kept;
  toast('');
  box.showModal();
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
  if (drafts()[key]) toast('書きかけを残しました。次に開くと戻ります。');
}
// 保存できたら閉じる。できなければ、書いたものを残したまま開いておく
async function closeAfter(job) {
  if (!store.remote && !await job) return false;
  const { key, was } = win, draft = { values: written(win.box), was, at: Date.now() };
  closeWin(true);
  if (store.remote) job.then(ok => { if (!ok) setDraft(key, draft); }); // 返事を待たずに閉じたので、失敗と分かったら書きかけに戻す
  return true;
}
for (const box of document.querySelectorAll('dialog')) {
  box.querySelector('.x').onclick = () => closeWin();
  box.addEventListener('cancel', e => { e.preventDefault(); closeWin(); }); // Escや、Androidの「戻る」
  // Escを続けて押すと、上の確認を通らずに閉じるブラウザがある
  box.addEventListener('close', () => { if (win?.box === box) keepDraft() ? closeWin() : box.showModal(); });
  box.addEventListener('input', e => {
    clearTimeout(win.timer); win.timer = setTimeout(keepDraft, 400);
    const max = e.target.maxLength; // 長い文を貼ると、黙って切れてしまうので知らせる
    toast(max > 0 && e.target.value.length >= max ? `この欄は${max}字までです。続きは入りません。` : '');
  });
  box.querySelector('.kept button').onclick = () => {
    fill(box, JSON.parse(win.first)); win.was = win.now;
    setDraft(win.key, null); showCount();
    box.querySelector('.kept').hidden = true;
  };
}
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
function openEdit(id) {
  if (!records) return;
  editing = id || null;
  const c = id ? find(id) : {};
  $('edit-title').textContent = id ? c.name : '会社を追加';
  $('f-del').hidden = !id;
  openWin('edit', [id || ''], Object.fromEntries(FIELDS.map(f => ['f-' + f, c[f]])));
}
const openBulk = () => openWin('bulk', [], {});
const newId = () => 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const v = Object.fromEntries(FIELDS.map(f => [f, $('f-' + f).value.trim()])), old = editing && find(editing);
  if (!v.name) { toast('会社名を入れてください。'); return $('f-name').focus(); }
  for (const [f, label] of [['url', '採用ページ'], ['mypage', 'マイページ']]) {
    const url = fixUrl(v[f]);
    if (url === null && v[f] !== old?.[f]) { toast(`${label}のURLを確かめてください。`); return $('f-' + f).focus(); }
    v[f] = url ?? v[f];
  }
  if (old) { // 変えた欄だけを保存する。書いている間に別の画面で直した欄を、古い中身に戻さないように
    const first = JSON.parse(win.first);
    return closeAfter(save(editing, Object.fromEntries(FIELDS.filter(f => $('f-' + f).value !== first['f-' + f]).map(f => [f, v[f]]))));
  }
  const twin = companies().find(c => norm(c.name) === norm(v.name));
  if (twin && win.asked !== v.name) {
    win.asked = v.name;
    return toast('同じ名前の会社があります。別に足すなら、もう一度「保存」を押してください。', 'その会社を開く', () => { closeWin(true); location.hash = page(twin); });
  }
  if (!await closeAfter(save(editing || newId(), { ...v, status: 'deck', at: Date.now(), reasons: [] }))) return;
  asking = null; location.hash = 'cards'; render(true);
});
$('bulk-form').addEventListener('submit', async e => {
  e.preventDefault();
  // すでにある会社と、貼り付けた中での重複は除く
  const have = new Set(companies().map(c => norm(c.name)));
  const names = $('b-names').value.split('\n').map(s => s.trim().slice(0, 80)).filter(s => s && !have.has(norm(s)) && have.add(norm(s)));
  if (!names.length) return toast('新しく追加する会社はありませんでした。');
  const some = names.slice(0, 100), rest = names.slice(100), at = Date.now();
  const job = write(() => store.saveAll(Object.fromEntries(some.map((name, i) => [newId(), { name, status: 'deck', at: at - i, reasons: [] }]))));
  if (rest.length) { // 一度に入れるのは100社まで。残りは欄に残して、続けて入れられるようにする
    if (!store.remote && !await job) return;
    $('b-names').value = rest.join('\n'); keepDraft();
    return toast(`100社をカードにしました。残りの${rest.length}社は、もう一度「追加」を押すと入ります。`);
  }
  if (await closeAfter(job)) toast(`${some.length}社をカードにしました。`);
});
$('add').onclick = () => openEdit(null);
$('f-del').onclick = async () => {
  const id = editing, c = find(id), before = records[id] || null;
  const more = [c.events.length && `予定${c.events.length}件`, c.notes.length && `面接記録${c.notes.length}件`].filter(Boolean).join('と');
  if (more && !confirm(`「${c.name}」を削除します。${more}も消えます。`)) return;
  // 最初から入っている会社は「消した」という印を残さないと、次に開いたとき戻ってしまう
  if (!await closeAfter(given(c) ? save(id, { status: 'gone' }) : putBack(id, null))) return;
  undo = { id, before };
  if (onCompany(location.hash)) location.hash = 'board'; else render(true);
  toast(`「${c.name}」を削除しました。`, '元に戻す', () => { undo = null; putBack(id, before); });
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
  if (old) toast(`${name}を削除しました。`, '元に戻す', () => saveItem(list, id, old));
}
// 年だけなど途中まで入れた日付は、空と同じ値で届く。黙って日付なしで保存しないように、別に調べる
function dateTrouble(el, old) {
  if (el.validity.badInput) return '日付が途中です。年月日をそろえるか、空にしてください。';
  const ahead = parseInt(el.value) - new Date().getFullYear();
  return el.value && el.value !== old && (ahead < -1 || ahead > 3) ? '日付の年を確かめてください。' : '';
}

function openEvent(id, item) {
  target = { id, item };
  const e = itemOf('events') || {};
  $('event-title').textContent = `${find(id).name}の予定`;
  $('v-del').hidden = !item;
  openWin('event', [id, item], { 'v-title': e.title, 'v-date': e.date, 'v-time': e.time });
}
$('event-form').addEventListener('submit', e => {
  e.preventDefault();
  const title = $('v-title').value.trim(), date = $('v-date').value, time = $('v-time').value, old = itemOf('events');
  const trouble = !title ? '内容を入れてください。' : dateTrouble($('v-date'), old?.date) || ($('v-time').validity.badInput ? '時刻が途中です。' : time && !date ? '時刻を入れるなら、日付も入れてください。' : '');
  if (trouble) return toast(trouble);
  closeAfter(saveItem('events', target.id, { id: target.item || shortId(), date, time, title, done: old ? old.done : false }));
});
$('v-del').onclick = () => dropItem('events', '予定');

const TEMPLATE = '【聞かれたこと】\n・\n\n【答えたこと】\n・\n\n【相手の反応・会社の雰囲気】\n・\n\n【次に直すこと】\n・';
// 書いている間に、別の画面で同じものが直されたか。直されていたら、上書きせず別の1件として残す
const changed = now => !!win.was && !!now && JSON.stringify(now) !== win.was;
const BOTH = '別の画面でも直されていたので、両方残しました。';
function openMemo(id, item) {
  target = { id, item };
  const old = itemOf('notes'), n = old || { date: iso(new Date()), text: TEMPLATE };
  $('m-del').hidden = !item;
  openWin('memo', [id, item], { 'm-title': n.title, 'm-date': n.date, 'm-text': n.text }, old && JSON.stringify(old));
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

// company は会社のページから書くとき、from は複製するときの元
function openSheet(id, company = '', from = '') {
  const s = id ? { ...records[id] } : { limit: 0, ...records[from], company };
  target = { id };
  $('e-company').innerHTML = '<option value="">共通（会社を決めない）</option>' + companies().filter(c => c.status === 'like' || c.id === s.company).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  $('e-del').hidden = !id;
  openWin('sheet', [id, company, from], { 'e-q': s.q, 'e-a': s.a, 'e-limit': s.limit || '', 'e-company': s.company }, id && JSON.stringify(records[id]));
  showCount();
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
  refresh();
  const both = changed(records[target.id]), id = both || !target.id ? 'e-' + shortId() : target.id;
  if (await closeAfter(putBack(id, { kind: 'es', q, a: text, limit, company: $('e-company').value, at: Date.now() })) && both) toast(BOTH);
});
$('e-del').onclick = async () => {
  const { id } = target, before = records[id];
  if (await closeAfter(putBack(id, null)) && before) toast('回答を削除しました。', '元に戻す', () => putBack(id, before));
};

// ===== 操作の受け口 =====
const actions = {
  like: () => decide('like'),
  pass: () => decide('pass'),
  later: () => { undo = null; save(deck()[0].id, { later: Date.now() }); },
  suggest: async () => { if (await saveWeights(suggestWeights(countReasons(companies()), weights()))) toast('理由に多く挙げた軸を「重視」にしました。'); },
  undo: () => { const u = undo; if (!u) return; undo = null; asking = null; putBack(u.id, u.before).then(() => render(true)); },
  next: async () => {
    // iPhoneでは、ボタンを押しても入力欄から焦点が外れない。打った直後の分も、ここで保存する
    const job = saveWhy();
    if (!store.remote && await job === false) return;
    asking = null; if (askFrom) location.hash = askFrom; else { render(true); scrollTo(0, 0); }
  },
  add: () => openEdit(null),
  bulk: openBulk,
  unsearch: () => { word = query = ''; render(true); },
  before: () => { if (confirm('ファイルを読み込む前の記録に戻します。そのあとに書いたものは消えます。よろしいですか。')) swapBefore(); },
  savebroken: () => download('jikulog-yomenakatta.txt', 'text/plain;charset=utf-8', store.broken()),
  dropbroken: () => { if (confirm('読めなかった記録を消しますか。元には戻せません。')) { store.dropBroken(); render(true); } },
  calendar: () => { download('jikulog-shimekiri.ics', 'text/calendar;charset=utf-8', makeCalendar(withDue())); toast('保存したファイルを開くと、カレンダーに入ります。'); },
  import: () => $('file').click(),
  export: () => {
    const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('');
    download(`jikulog-${day}.json`, 'application/json', makeBackup(records));
    try { localStorage.setItem(BACKUP_AT, Date.now()); } catch {}
    render(true);
    toast('記録をファイルに書き出しました。');
  },
  copy: () => copyText(axisText()),
};
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('コピーしました。'); }
  catch { toast('コピーできませんでした。'); }
}
main.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !records) return;
  const d = b.dataset;
  if (d.do) actions[d.do]();
  else if (d.edit) openEdit(d.edit);
  else if (d.view) { boardView = d.view; render(true); }
  else if ('only' in d) { only = d.only; render(true); }
  else if (d.tab) { tab = d.tab; render(true); }
  else if (d.month) { month = new Date(month.getFullYear(), month.getMonth() + Number(d.month), 1); day = ''; render(true); }
  else if (d.day) { day = day === d.day ? '' : d.day; render(true); }
  else if (d.rate) save(d.id, { rate: find(d.id).rate === Number(d.rate) ? 0 : Number(d.rate) }); // 同じ星をもう一度押すと消す
  else if (d.move) save(d.id, { stage: STAGES[d.move] });
  else if (d.end) save(d.id, { end: d.end });
  else if ('event' in d) openEvent(d.id, d.event);
  else if ('memo' in d) openMemo(d.id, d.memo);
  else if ('sheet' in d) openSheet(d.sheet, d.company);
  else if (d.dup) openSheet('', '', d.dup);
  else if (d.copy) copyText(records[d.copy].a);
  else if (d.back) save(d.back, { status: 'deck', later: 0 });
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
  const set = done => { const x = itemOf('events', id, check); return x && saveItem('events', id, { ...x, done }); };
  // 済みにした予定は一覧から消えるので、押し間違いを戻せるようにする
  if (!await set(done)) render(true); // 保存できなければ印も戻す
  else if (done) toast('済みにしました。', '元に戻す', () => set(false));
});
main.addEventListener('input', e => { if (e.target.id === 'why') { clearTimeout(whyTimer); whyTimer = setTimeout(saveWhy, 500); } });
main.addEventListener('change', e => { if (e.target.id === 'co-sort') { sortBy = e.target.value; $('co-list').innerHTML = boardList(); } });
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
let here = location.hash, listFrom = ''; // いまの画面と、会社のページを開く前にいた一覧
const spots = {};                        // 画面ごとの位置
const onCompany = hash => hash.startsWith('#c-');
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
  if (to !== '#compare') grading = held = null;
  tab = asked ? 'info' : 'plan';
  render(true);
  const spot = back && spots[to];
  if (spot && main.querySelector('.kanban')) main.querySelector('.kanban').scrollLeft = spot.side || 0;
  scrollTo(0, spot ? spot.y : 0);
  if (grading) main.querySelector('.rank.open')?.scrollIntoView();
});

// ===== 画面を離れるときと、戻ってきたとき =====
function leave() { keepDraft(); saveWhy(); }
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
let shown = '';
setInterval(() => {
  if (!records || document.hidden) return;
  const now = iso(new Date()) + agenda().filter(isLate).length;
  if (shown && now !== shown) comeBack();
  shown = now;
}, 60000);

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
  store = await openStore(
    all => { records = all; render(); if (first) { first = false; queueMicrotask(restore); } },
    text => { records ? toast(text) : main.innerHTML = `<p class="lead">${esc(text)}</p>`; });
  $('where').textContent = store.where;
  if (!records) return;
  render(!asking); // 保存場所の説明や、読めなかった記録の知らせは、ここで初めて出せる
  if (!win) offerDraft();
}
hot?.ready ? hot.ready(start) : start(hot?.data);
}
