// 保存の係。画面側（app.js）は「どこに保存しているか」を知らなくてよい。
//  1. claude.ai上で開いたとき … 自分専用の保存場所（ほかの人からは見えず、スマホとPCで共通）
//  2. ファイルを直接開いたとき … このブラウザの中（localStorage）
const LOCAL_KEY = 'jikulog-v1';

async function openStore(onData, onProblem) {
  const api = window.claude;
  if (api && api.use) {
    const [db, user] = await Promise.all([api.use('db'), api.use('user')]);
    const uid = user ? await user.id() : null;
    if (db && uid) return cloudStore(db, uid, onData, onProblem);
  }
  return localStore(onData, onProblem);
}

function cloudStore(db, uid, onData, onProblem) {
  const col = db.collection('data/users/' + uid);
  const timer = setTimeout(() => onProblem('記録をまだ読み込めません。通信を確認してください。つながると自動で表示します。'), 10000);
  let ready = false;
  col.onSnapshot(snap => {
    // 手元の古い控えで始めると新しい記録を上書きしかねないので、確定した内容を待つ
    if (!ready && snap.metadata.fromCache) return;
    ready = true;
    clearTimeout(timer);
    const all = {};
    snap.docs.forEach(d => { all[d.id] = d.data(); });
    onData(all);
  }, () => { clearTimeout(timer); onProblem('記録につながらなくなりました。ページを開き直してください。'); });

  // 同じ会社への書き込みが重ならないよう、1つずつ順番に送る
  const queue = {};
  const inOrder = (id, job) => (queue[id] = (queue[id] || Promise.resolve()).catch(() => {}).then(job));
  return {
    where: '記録はあなた専用の場所に保存され、企業や大学には送られません。',
    save: (id, rec) => inOrder(id, () => col.doc(id).set(rec)),
    remove: id => inOrder(id, () => col.doc(id).delete()),
    saveAll: recs => Promise.all(Object.entries(recs).map(([id, rec]) => inOrder(id, () => col.doc(id).set(rec)))),
  };
}

function localStore(onData, onProblem) {
  let all = {};
  let where = '記録はこのブラウザの中だけに保存されます。履歴やサイトデータを消すと、記録も消えます。';
  const read = () => { all = JSON.parse(localStorage.getItem(LOCAL_KEY)) || {}; };
  try { read(); }
  catch { where = 'このブラウザでは保存できません。閉じると記録は消えます。'; }
  const flush = async () => {
    onData({ ...all });
    localStorage.setItem(LOCAL_KEY, JSON.stringify(all)); // 失敗したら呼び出し側が知らせる
  };
  // 2つのタブで開いていると、片方の古い控えで上書きしかねない。書く直前に、今の保存内容を読み直す
  const latest = () => { try { if (localStorage.getItem(LOCAL_KEY)) read(); } catch {} };
  addEventListener('storage', e => { if (e.key === LOCAL_KEY) { latest(); onData({ ...all }); } }); // ほかのタブでの変更
  queueMicrotask(() => onData({ ...all }));
  return {
    where,
    save: (id, rec) => { latest(); all[id] = rec; return flush(); },
    remove: id => { latest(); delete all[id]; return flush(); },
    saveAll: recs => { latest(); Object.assign(all, recs); return flush(); }, // 読み込みのときに、まとめて重ねる
  };
}
