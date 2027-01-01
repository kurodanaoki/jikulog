// store/app-store-connect.md の枠の文が、App Store Connect の上限に収まっているかを数える。実行: node tools/store-count.mjs
import { readFileSync } from 'node:fs';
const text = readFileSync(new URL('../store/app-store-connect.md', import.meta.url), 'utf8').replaceAll('\r', '');
const found = [...text.matchAll(/<!-- count: (chars|bytes) (\d+) -->\n```\n([\s\S]*?)\n```/g)];
if (!found.length) throw new Error('数える枠が見つかりません');
for (const [, unit, max, body] of found) {
  const n = unit === 'bytes' ? Buffer.byteLength(body) : [...body].length, over = n > max;
  if (over) process.exitCode = 1;
  console.log(`${over ? '超過' : 'OK'}  ${n} / ${max}${unit === 'bytes' ? 'バイト' : '字'}  ${body.split('\n')[0].slice(0, 24)}`);
}
