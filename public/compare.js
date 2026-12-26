// 会社くらべの計算と、面接で聞かれた質問を集める係。
// 画面には触らず、受け取った値から答えを出すだけにしてある（tests/check.js で確かめやすい）。

// 軸の重み。「必須」は3倍で数えるうえ、2点以下なら「条件に届かない」と知らせる
const WEIGHTS = ['見ない', 'ふつう', '重視', '必須'];
const weightOf = (weights, axis) => weights?.[axis] ?? 1;

// 点数 = 重み×評価の合計 ÷ その満点 × 100。まだ付けていない軸は、分母にも入れない
function scoreOf(scores = {}, weights, axes) {
  const used = axes.filter(a => weightOf(weights, a) > 0), done = used.filter(a => scores[a]);
  const got = done.reduce((n, a) => n + weightOf(weights, a) * scores[a], 0);
  const full = done.reduce((n, a) => n + weightOf(weights, a) * 5, 0);
  return {
    point: full ? Math.round(got / full * 100) : null,
    done: done.length, all: used.length,
    lack: done.filter(a => weightOf(weights, a) === 3 && scores[a] <= 2), // 必須なのに低い軸
  };
}

// 高い順。必須の条件に届かない会社は点数が高くても後ろ、まだ付けていない会社は最後
function rankCompanies(list, weights, axes) {
  return list.map(c => ({ c, s: scoreOf(c.scores, weights, axes) }))
    .sort((x, y) => (x.s.point === null) - (y.s.point === null) || (x.s.lack.length > 0) - (y.s.lack.length > 0) || y.s.point - x.s.point);
}

// 理由の集計から重みの案を作る。何度も理由に挙げた軸を「重視」にする。自分で決めた「必須」と「見ない」は変えない
function suggestWeights(rows, weights) {
  const most = Math.max(0, ...rows.map(r => r.like + r.pass));
  return Object.fromEntries(rows.map(r => [r.name, [0, 3].includes(weightOf(weights, r.name)) ? weightOf(weights, r.name) : most >= 2 && r.like + r.pass >= Math.max(2, most / 2) ? 2 : 1]));
}

// 面接の記録から、「【聞かれたこと】」のような見出しの下に書いた行を取り出す
function partOf(text, title) {
  const part = String(text || '').split(`【${title}】`)[1];
  return part ? part.split('【')[0].split('\n').map(s => s.replace(/^[\s・\-*]+/, '').trim()).filter(Boolean) : [];
}
const askedIn = text => partOf(text, '聞かれたこと');
