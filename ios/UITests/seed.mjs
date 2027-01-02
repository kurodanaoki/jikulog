// 試し組みのシミュレータに、通知の試験用の記録を置く。実行: node ios/UITests/seed.mjs <アプリのデータの場所>
// 新しい方のファイルは、わざと文字の途中で切る。アプリが、残った方から開けることも一緒に見る
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const box = join(process.argv[2], 'Library', 'jikulog'), files = readdirSync(box);
console.log('アプリが書いたファイル：' + files.join(' '));
if (!files.some(name => /^kiroku-[ab]\.txt$/.test(name))) throw new Error('アプリの記録が、決めた場所にない');

const packFile = vm.runInNewContext(readFileSync(new URL('../../app-ios/plan.js', import.meta.url), 'utf8') + '\n;packFile');
const two = n => String(n).padStart(2, '0');
const at = new Date(Date.now() + (2 * 60 + 7) * 60000); // 面接の2時間前、つまり6〜7分後に知らせが鳴る
const date = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`, time = `${two(at.getHours())}:${two(at.getMinutes())}`;
const text = JSON.stringify({ 'jikulog-v1': JSON.stringify({ 'c-tsuchi': { name: '通知の試験社', status: 'like', stage: '面接中', hist: ['気になる', '面接中'], at: Date.now(), reasons: [], why: '', note: '', scores: {}, notes: [],
  events: [{ id: 'ev1', date, time, title: '二次面接', done: false }] } }) });
const n = Date.now(); // アプリが書いたものより、必ず新しい番号になる
writeFileSync(join(box, 'kiroku-a.txt'), packFile(n, text));
const whole = Buffer.from(packFile(n + 1, text)), cut = whole.indexOf(Buffer.from('試')) + 1; // 1文字3バイトの、1バイト目の後ろ
writeFileSync(join(box, 'kiroku-b.txt'), whole.subarray(0, cut));
console.log(`面接は ${date} ${time}`);
