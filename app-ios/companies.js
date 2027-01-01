// iPhone版では、実在の会社を最初から入れない
const STARTER = [];

// 「見本で試す」で入れる、架空の会社。日付は押した日から数える。idを mihon で始めて、あとで見本だけを消せるようにする
function samples(today) {
  const day = n => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10), at = Date.parse(today + 'T00:00:00Z');
  const passed = ['気になる', '応募準備', '書類提出済み', '面接中'];
  const like = (stage, n, rest) => ({ status: 'like', stage, hist: passed.slice(0, n), at, reasons: [], why: '', note: '', events: [], notes: [], scores: {}, ...rest });
  return {
    'c-mihon1': like('面接中', 4, { name: 'みほんソフトウェア', field: 'ソフトウェア', place: '東京', biz: '学校向けの連絡アプリを作る、架空の会社。', rate: 5, course: '本選考',
      reasons: ['事業内容', '職種・技術'], why: '授業で使ったアプリを、作る側で良くしたい', scores: { 事業内容: 5, '職種・技術': 4, 勤務地: 3, 働き方: 4 },
      events: [{ id: 'ev1', date: day(1), time: '13:30', title: '一次面接', done: false }, { id: 'ev2', date: day(-9), time: '', title: 'ES締切', done: true }],
      notes: [{ id: 'nt1', date: day(-16), title: '会社説明会', text: '【聞かれたこと】\n・説明会に来た理由\n・使ったことのあるアプリ\n\n【答えたこと】\n・授業の連絡で使っている\n\n【次に直すこと】\n・結論から話す\n・数字を1つ入れる' }] }),
    'c-mihon2': like('応募準備', 2, { name: 'みほん電機', field: 'メーカー', place: '大阪', biz: '家庭用の小さなロボットを作る、架空の会社。', rate: 4, course: '本選考',
      reasons: ['事業内容', '人・雰囲気'], why: '説明会の社員が、失敗した話もしてくれた', scores: { 事業内容: 4, '人・雰囲気': 5, 勤務地: 4 },
      events: [{ id: 'ev1', date: day(3), time: '23:59', title: 'ES締切', done: false }] }),
    'c-mihon3': like('書類提出済み', 3, { name: 'みほんゲームズ', field: 'ゲーム', place: '京都', biz: 'スマホのパズルゲームを作る、架空の会社。', rate: 3, course: 'インターン',
      reasons: ['職種・技術'], why: '', events: [{ id: 'ev1', date: day(6), time: '', title: 'Webテスト締切', done: false }] }),
    'c-mihon4': like('気になる', 1, { name: 'みほん放送', field: '広告・制作', place: '東京', biz: '地域の番組と動画を作る、架空の会社。',
      reasons: ['事業内容'], events: [{ id: 'ev1', date: day(12), time: '10:00', title: '会社説明会', done: false }] }),
    'c-mihon5': { name: 'みほん物流', field: '物流', place: '全国', biz: '倉庫と配送を受け持つ、架空の会社。', status: 'pass', at, reasons: ['勤務地'], why: '転勤が多そう' },
    'c-mihon6': { name: 'みほん印刷', field: 'メーカー', place: '名古屋', biz: '本と包み紙を印刷する、架空の会社。', status: 'deck', at, reasons: [] },
    'c-mihon7': { name: 'みほんトラベル', field: '小売・サービス', place: '福岡', biz: '学生旅行を企画する、架空の会社。', status: 'deck', at: at - 1, reasons: [] },
    'e-mihon1': { kind: 'es', q: '学生時代に最も力を入れたことを教えてください。', a: '学園祭の受付を、紙から自作の入力フォームに変えました。前の年は入口に30分の列ができていたため、係の5人に困りごとを聞き、入力する項目を9つから3つに減らしました。当日の待ち時間は5分ほどになりました。使う人に先に聞くことの大切さを学びました。',
      limit: 400, company: 'c-mihon1', at, type: 'ガクチカ', sent: day(-10) },
    'e-mihon2': { kind: 'es', q: '当社を志望する理由を教えてください。', a: '暮らしの中で使うロボットを、使う人の声を聞きながら作りたいからです。', limit: 300, company: 'c-mihon2', at: at - 1, type: '志望動機' },
  };
}
