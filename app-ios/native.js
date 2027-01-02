// iPhone版だけの係。Capacitorの部品（端末のファイル、通知、カレンダー、共有、確認の小窓）とのやり取りを、ここに集める。
// store.js と app.js は window.native があるかどうかで、Web版とiPhone版を見分ける。だから、どちらよりも先に読む
{
// 組み立て道具（bundler）を使わないので、各部品のJSは読み込まず、名前で呼び出す。中身はSwift側にある
const part = name => Capacitor.registerPlugin(name);
const Files = part('Filesystem'), Notices = part('LocalNotifications'), Calendar = part('Calendar'), Share = part('Share'), Dialog = part('Dialog'), App = part('App'), Haptics = part('Haptics');
const TEXT = { encoding: 'utf8', recursive: true };
const wait = ms => new Promise(done => setTimeout(done, ms));

// ===== 記録の置き場所 =====
// iOSのlocalStorageは、空き容量が減ると消されることがある。だから自分のファイルに置く（Library の中。iPhoneのバックアップに入る）。
// Filesystemの書き込みは、途中で落ちると半分だけ書けたファイルになる。
// そこで a と b の2つに交互に書く。読むときは、壊れていない方のうち、番号の新しい方を使う
const place = name => ({ path: 'jikulog/' + name, directory: 'LIBRARY' });
// 文字の途中で切れたファイルは、utf8 と指定して読むと、読み込みそのものが失敗する（日本語は1文字が3バイト）。
// 切れているだけなのか、本当に読めないのかを見分けられるよう、そのままの形（base64）で受け取り、ここで文字に直す
const readText = async name => new TextDecoder().decode(Uint8Array.from(atob((await Files.readFile(place(name))).data), c => c.charCodeAt(0)));
function shelf(name, keep) { // keep は、書けなかったときも手元の中身を戻さない棚
  let mem = {}, done = {}, n = 0, slot = 'a', version = 0, saved = 0, running = false, behind = false, waiting = [];
  const file = s => `${name}-${s}.txt`;
  async function read(s) {
    for (let i = 0; ; i++) {
      try { return await readText(file(s)); }
      catch (e) {
        if (e.code === 'OS-PLUG-FILE-0008') return null; // まだ一度も書いていない
        if (i === 2) throw e; // ファイルはあるのに読めない。ないものとして始めると、上書きしてしまう
        await wait(200);
      }
    }
  }
  async function load() {
    const raw = [];
    let trouble = null;
    for (const s of ['a', 'b']) try { const text = await read(s); if (text !== null) raw.push({ s, text, ok: unpackFile(text) }); } catch (e) { trouble = e; }
    const best = raw.filter(x => x.ok).sort((x, y) => y.ok.n - x.ok.n)[0];
    if (!best && trouble) { n = Date.now(); throw trouble; } // それでも書き始めるとき（書きかけと印）に、読めなかった方より新しい番号になるように
    mem = best ? JSON.parse(best.ok.text) : {};
    n = best ? best.ok.n : 0; slot = best?.s === 'a' ? 'b' : 'a';
    done = { ...mem };
    const torn = raw.filter(x => !x.ok).map(x => file(x.s));
    if (best && torn.length) change(); // 切れた方を、いまの中身で書き直す。開くたびに同じ知らせを出さないため
    return { lost: !!best && (!!trouble || torn.length > 0), torn: best ? [] : torn };
  }
  async function run() {
    while (saved < version) {
      const now = version, copy = { ...mem };
      try {
        await Files.writeFile({ ...place(file(slot)), ...TEXT, data: packFile(n + 1, JSON.stringify(copy)) });
        n++; slot = slot === 'a' ? 'b' : 'a'; done = copy; saved = now;
        waiting = waiting.filter(w => w.version > now || w.ok());
      } catch (e) {
        if (version > now) continue; // 待つ間に次の変更が来ていれば、それも合わせて書き直す
        if (keep) behind = true; else mem = { ...done };
        saved = version;
        const all = waiting; waiting = [];
        all.forEach(w => w.no(e));
      }
    }
    running = false;
  }
  const change = () => { version++; if (!running) { running = true; Promise.resolve().then(run); } }; // 同じときに重なった変更は、1回にまとめて書く
  return {
    load,
    get: key => mem[key] ?? null,
    keys: () => Object.keys(mem),
    put(key, value) {
      if (value === null) { if (!(key in mem)) return; delete mem[key]; } else { if (mem[key] === String(value)) return; mem[key] = String(value); }
      change();
    },
    // いまの中身が書き終わるのを待つ。前に書けなかった棚は、もう一度書いてみる
    flush: () => new Promise((ok, no) => {
      if (behind) { behind = false; change(); }
      if (saved === version) ok(); else waiting.push({ version, ok: () => { ok(); }, no });
    }),
  };
}
// 大きくて大事な「記録」と、打つたびに変わる「書きかけと印」を分ける
const records = shelf('kiroku'), rest = shelf('kakikake', true);
const shelfOf = key => (/^jikulog-(v1|before-import|broken-)/.test(key) ? records : rest);
// 使える中身が1つもなかったファイル {記録の名前: 中の文章}。a と b はこのあと上書きするので、別の名前に変えてよけておく。
// 名前を変えるだけなら、空き容量がなくてもできる
const apart = {}, APART = 'jikulog-broken-';
async function putAside(files) {
  for (const name of files) await Files.rename({ from: place(name).path, to: place(`broken-${Date.now()}-${name}`).path, directory: 'LIBRARY' });
  const { files: all } = await Files.readdir({ path: 'jikulog', directory: 'LIBRARY' }).catch(() => ({ files: [] })); // まだ一度も書いていなければ、入れ物もない
  for (const { name } of all) if (name.startsWith('broken-')) apart[APART + name] = await readText(name).catch(() => '（中身を読めませんでした）') || '（中身は空でした）';
}
const disk = {
  async load() {
    const got = await records.load();
    await putAside(got.torn); // よけられなければ、ここで止まる。始めてしまうと、残したい中身を上書きする
    disk.lost = got.lost ? '最後に直した所を、1つ読めませんでした。新しく書いた記録を確かめてください。' : '';
    // 書きかけと印が読めなくても、無事な記録は開く
    disk.reset = await rest.load().then(x => x.torn.length > 0, () => true);
    if (disk.reset) disk.lost ||= '書きかけと通知の設定を読めませんでした。「記録と設定」で、通知を選び直してください。';
  },
  getItem: key => apart[key] ?? shelfOf(key).get(key),
  setItem: (key, value) => shelfOf(key).put(key, value),
  removeItem(key) {
    if (!(key in apart)) return shelfOf(key).put(key, null);
    Files.deleteFile(place(key.slice(APART.length))).catch(() => {}); // 消せなければ、次に開いたときにまた出る
    delete apart[key];
  },
  keys: () => [...Object.keys(apart), ...records.keys(), ...rest.keys()],
  flush: key => shelfOf(key).flush(),
  where: '記録はこのiPhoneの中に保存され、アプリが外に送ることはありません。iPhoneのバックアップを使っていれば、その中にも入ります。',
  failed: 'iPhoneに保存できませんでした。空き容量を確かめて、もう一度操作してください。',
};

// ===== 知らせ =====
let wanted = null, sending = null;
// 頼んだ知らせのうち、端末に入っていない数。schedule は、端末が断っても成功と返すことがあるので、入ったかを聞いて確かめる
async function missing(list) {
  for (let i = 0; ; i++) {
    const have = new Set((await Notices.getPending()).notifications.map(x => x.id)), left = list.filter(x => !have.has(x.id) && x.schedule.at > Date.now()).length;
    if (!left || i === 3) return left;
    await wait(300); // 端末が受け付けるまで、少しかかる
  }
}
// いま入っている知らせとくらべて、要らないものを消し、残りを入れる（同じ番号のものは入れ替わる）
async function send() {
  while (wanted) {
    const list = wanted; wanted = null;
    native.allowed = (await Notices.checkPermissions()).display;
    const old = (await Notices.getPending()).notifications.map(x => x.id).filter(id => !list.some(x => x.id === id));
    if (old.length) await Notices.cancel({ notifications: old.map(id => ({ id })) });
    // 許可を聞く前に schedule を呼ぶと、iOSの確認がいきなり出てしまう
    if (native.allowed !== 'granted') { native.missed = 0; continue; }
    if (list.length) await Notices.schedule({ notifications: list });
    native.missed = await missing(list);
  }
}

// ===== 文字の大きさ =====
// 「設定」で選んだ文字の大きさを調べて、画面の文字に掛ける。標準は17。大きすぎると1行に入らないので1.4倍まで
function fitText() {
  const probe = document.createElement('span');
  probe.style.cssText = 'font:-apple-system-body;position:absolute;visibility:hidden';
  document.body.append(probe);
  const size = probe.style.font ? parseFloat(getComputedStyle(probe).fontSize) : 17;
  probe.remove();
  const scale = Math.min(1.4, Math.max(1, size / 17));
  document.body.style.webkitTextSizeAdjust = Math.round(scale * 100) + '%';
  document.body.style.setProperty('--big', scale); // 文字に合わせて広げる所（日付の柱など）に使う
  document.body.classList.toggle('big', scale > 1.15);
}

let asked = 0;
const native = window.native = {
  disk, samples, plan: noticePlan,
  allowed: '', // 通知の許可。granted / denied / prompt。空は、まだ調べていない
  missed: 0,   // 入れられなかった知らせの数
  async ask(message, okButtonTitle) {
    if (Date.now() - asked < 800) return false; // 二度押しで小窓を2つ出そうとすると、2つ目は返事が来ない
    asked = Date.now();
    return (await Dialog.confirm({ message, okButtonTitle, cancelButtonTitle: 'やめる' })).value;
  },
  remind(list) { wanted = list; return sending ||= send().catch(e => { native.missed = 1; console.error('知らせを入れられない', e.message); }).finally(() => { sending = null; if (wanted) native.remind(wanted); }); },
  async allow() {
    try { native.allowed = (await Notices.requestPermissions()).display; } catch { return false; }
    return native.allowed === 'granted';
  },
  openSettings: () => { location.href = 'app-settings:'; }, // iOSの決まった名前（UIApplication.openSettingsURLString）。設定のジクログの所が開く
  // ファイルを作って共有の画面に渡す。取りやめたら false。
  // 受け取る側が読み終える前に消さないよう、片付けは次に開いたときにする
  async share(name, text) {
    const { uri } = await Files.writeFile({ path: 'jikulog-out/' + name, directory: 'TEMPORARY', ...TEXT, data: text });
    try { await Share.share({ files: [uri] }); return true; }
    catch (e) { if (/cancel|in progress/i.test(e.message)) return false; throw e; }
  },
  // saved=入れた、denied=許可がない（iOS 16だけ）、failed=追加画面を開けない、空=取りやめた
  async addCalendar(c, title) {
    try { await Calendar.createEventInteractively(calendarEvent(c, title)); return 'saved'; }
    catch (e) { return { 'OS-PLUG-CLDR-0006': '', 'OS-PLUG-CLDR-0003': '', 'OS-PLUG-CLDR-0020': 'denied' }[e.code] ?? 'failed'; }
  },
  async copy(text) {
    try { await navigator.clipboard.writeText(text); } catch { // アプリの中では断られることがある。そのときは、見えない欄を選んで写す
      const t = document.createElement('textarea');
      t.value = text; t.readOnly = true; t.style.cssText = 'position:fixed;top:0;opacity:0';
      document.body.append(t); t.select();
      const ok = document.execCommand('copy'); t.remove();
      if (!ok) throw new Error('コピーできない');
    }
  },
  tap: () => { Haptics.impact({ style: 'LIGHT' }).catch(() => {}); },
  // 入力の窓を、キーボードの上の残りに合わせる。--kb はキーボードに隠れる高さ
  fit(box) {
    const view = visualViewport, kb = Math.max(0, document.documentElement.clientHeight - view.height - view.offsetTop);
    box.style.setProperty('--kb', kb + 'px');
    if (box.classList.toggle('typing', kb > 80)) requestAnimationFrame(() => { const el = document.activeElement; if (box.contains(el) && !el.classList.contains('paper')) el.scrollIntoView({ block: 'nearest' }); });
  },
  // 記録を読み終えて、画面が出たあと。ここで初めて、押された通知を受け取る（押されて起動したときの分は、iOS側が取っておいてくれる）
  ready({ leave, comeBack, company }) {
    Files.rmdir({ path: 'jikulog-out', directory: 'TEMPORARY', recursive: true }).catch(() => {});
    App.addListener('pause', leave);
    App.addListener('resume', () => { fitText(); comeBack(); });
    Notices.addListener('localNotificationActionPerformed', ({ actionId, notification }) => { if (actionId === 'tap') company(notification.extra?.c || ''); });
  },
  cannotRead(main, again) {
    main.innerHTML = '<div class="empty"><h2>記録を読み込めませんでした</h2><p>記録は消していません。少し待ってから、もう一度押してください。何度も出るときは、iPhoneの空き容量を確かめ、再起動してください。アプリを消すと記録も消えるので、消さないでください。</p><div class="row"><button class="btn main">もう一度読み込む</button></div></div>';
    // 続けて押すと読み込みが二重に走り、先に開いた画面で直した分を、あとの読み込みが消してしまう
    main.querySelector('button').onclick = e => { e.target.disabled = true; e.target.textContent = '読み込んでいます'; again(); };
  },
};
fitText();
}
