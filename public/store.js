// 保存の係。画面側（app.js）は「どこに保存しているか」を知らなくてよい。
//  1. claude.ai上で開いたとき … 自分専用の保存場所（ほかの人からは見えず、スマホとPCで共通）
//  2. ファイルを直接開いたとき … このブラウザの中（localStorage）
const LOCAL_KEY = 'jikulog-v1';
const BROKEN_KEY = 'jikulog-broken-';       // 読めなくなった記録をよけておく場所。後ろに日時が付く
const BEFORE_KEY = 'jikulog-before-import'; // ファイルを読み込む直前の記録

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
    remote: true, // 圏外だと、保存の返事がつながるまで来ない。画面は返事を待たずに進める
    failed: '保存できませんでした。通信を確認して、もう一度操作してください。',
    save: (id, rec) => inOrder(id, () => col.doc(id).set(rec)),
    remove: id => inOrder(id, () => col.doc(id).delete()),
    saveAll: recs => Promise.all(Object.entries(recs).map(([id, rec]) => inOrder(id, () => col.doc(id).set(rec)))),
  };
}

function localStore(onData, onProblem) {
  let all = {}, text = null;
  let blocked = false; // 保存を禁じているブラウザ。開いている間だけ覚えておく
  let stuck = false;   // 読めない記録をよけられなかった。上書きしないよう、保存を断る
  try { text = localStorage.getItem(LOCAL_KEY); } catch { blocked = true; }
  try { if (text) all = mend(JSON.parse(text)); }
  catch {
    // 途中で切れた記録でも、中の文章は読めることがある。上書きしないように、別の名前へ移してから始める
    try { localStorage.setItem(BROKEN_KEY + Date.now(), text); localStorage.removeItem(LOCAL_KEY); }
    catch { stuck = true; }
  }

  // 2つのタブで開いていると、片方の古い控えで上書きしかねない。使う直前に、今の保存内容を読み直す
  const latest = () => {
    try { const now = localStorage.getItem(LOCAL_KEY); if (now) all = mend(JSON.parse(now)); } catch {}
    return { ...all };
  };
  const check = () => { if (stuck) throw new Error('読めない記録が残っている'); };
  // 先に保存し、できたときだけ画面に渡す。逆にすると、保存できていないものが保存できたように見える
  const write = async next => {
    check();
    if (!blocked) localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    all = next;
    onData({ ...all });
  };
  const keepBefore = () => { check(); if (!blocked) localStorage.setItem(BEFORE_KEY, JSON.stringify({ at: Date.now(), records: latest() })); };
  const before = () => { try { return JSON.parse(localStorage.getItem(BEFORE_KEY)); } catch { return null; } };
  const brokenKeys = () => (blocked ? [] : stuck ? [LOCAL_KEY] : Object.keys(localStorage).filter(k => k.startsWith(BROKEN_KEY)));

  addEventListener('storage', e => { if (e.key === LOCAL_KEY) onData(latest()); }); // ほかのタブでの変更
  queueMicrotask(() => onData({ ...all }));
  return {
    blocked,
    where: blocked ? 'このブラウザでは保存できません。閉じると記録は消えます。' : '記録はこのブラウザの中だけに保存されます。履歴やサイトデータを消すと、記録も消えます。',
    failed: 'この端末に保存できませんでした。空き容量が足りないか、保存が止められています。',
    now: latest,
    save: (id, rec) => write({ ...latest(), [id]: rec }),
    remove: id => { const next = latest(); delete next[id]; return write(next); },
    saveAll: recs => write({ ...latest(), ...recs }), // まとめて重ねる
    // ファイルを読み込む前の記録。戻すときも今の記録と入れ替えるので、戻したことも取り消せる
    keepBefore, before,
    swapBefore: async () => { const old = before(); keepBefore(); await write(mend(old.records)); },
    // 読めなかった記録の中身と、それを消す操作
    broken: () => brokenKeys().map(k => localStorage.getItem(k)).join('\n\n'),
    dropBroken: () => { brokenKeys().forEach(k => localStorage.removeItem(k)); stuck = false; },
  };
}
