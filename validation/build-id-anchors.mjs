// 生成「回答编号 → 时间」的参照表 server/livegen/id-anchors.json，给实时生成推算回答时间用。
// 来源：已整理的 26 道题里有准确发布时间的回答（话题数据 + refresh-samples.json 的 metadata）。
// 旧编号（不足 18 位）全站按时间递增：按编号在前后两条参照之间线性插值。
// 新编号（18 位及以上，2025 年 4 月起）自带时间：(编号 >> 22) + 1292780000000 毫秒，这里只做校准检查。
// 用法：node validation/build-id-anchors.mjs
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { timelines } from '../server/timeline.mjs';
import { idClock } from '../server/livegen/dating.mjs';

const exact = new Map();
for (const [, t] of timelines) for (const a of Object.values(t.answers)) if (a.dateSource === 'created' && a.createdAt) exact.set(a.id, Math.round(Date.parse(a.createdAt) / 1000));
const refresh = JSON.parse(readFileSync(new URL('../server/data/refresh-samples.json', import.meta.url), 'utf8'));
for (const q of Object.values(refresh.questions)) for (const [id, v] of Object.entries(q.metadata ?? {})) if (v.createdAt && !exact.has(id)) exact.set(id, v.createdAt);

const modern = [...exact].filter(([id]) => id.length >= 18);
const calibrated = modern.filter(([id, t]) => Math.abs(idClock(id) - t) <= 120);
assert.ok(calibrated.length >= 30 && calibrated.length / modern.length > 0.92, '新编号的时间校准没通过');

const legacy = [...exact].filter(([id]) => id.length < 18).sort((a, b) => (BigInt(a[0]) < BigInt(b[0]) ? -1 : 1));
for (let i = 1; i < legacy.length; i++) assert.ok(legacy[i][1] >= legacy[i - 1][1], `旧编号的时间出现倒序：${legacy[i][0]}`);
// 留一法检验：去掉某条参照，用前后两条插值，年份应一致
const year = (s) => new Date((s + 28800) * 1000).getUTCFullYear();
let same = 0;
for (let i = 1; i < legacy.length - 1; i++) {
  const [a, b, c] = [legacy[i - 1], legacy[i], legacy[i + 1]];
  const f = Number(BigInt(b[0]) - BigInt(a[0])) / Number(BigInt(c[0]) - BigInt(a[0]));
  if (year(a[1] + f * (c[1] - a[1])) === year(b[1])) same++;
}
const holdout = same / (legacy.length - 2);
assert.ok(holdout >= 0.98, `旧编号插值的年份一致率只有 ${holdout}`);

const out = {
  note: '回答编号 → 发布时间（秒）的参照点，由 validation/build-id-anchors.mjs 生成，不要手改',
  clockFirst: Math.min(...calibrated.map(([, t]) => t)),
  legacy,
};
writeFileSync(fileURLToPath(new URL('../server/livegen/id-anchors.json', import.meta.url)), `${JSON.stringify(out)}\n`);
console.log({ legacyAnchors: legacy.length, modernCalibrated: `${calibrated.length}/${modern.length}`, holdoutYearAgreement: Number(holdout.toFixed(4)), from: new Date(legacy[0][1] * 1000).toISOString().slice(0, 10), to: new Date(legacy.at(-1)[1] * 1000).toISOString().slice(0, 10) });
