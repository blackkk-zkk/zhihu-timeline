// 实时生成 · 由回答编号推算发布时间。回答列表接口不给发布时间，但编号和时间一一对应：
// - 新编号（18 位及以上，2025 年 4 月起）自带时间戳：(编号 >> 22) + 1292780000000 毫秒，实测误差在 2 分钟内
// - 旧编号全站按时间递增：在参照表（id-anchors.json，已整理题目里有准确时间的回答）里找前后两条，按编号线性插值
// 推算出的时间在页面上标「约」，和接口给出的准确时间区分开。
import { readFileSync } from 'node:fs';

const table = JSON.parse(readFileSync(new URL('./id-anchors.json', import.meta.url), 'utf8'));
const anchors = table.legacy.map(([id, t]) => ({ key: BigInt(id), t }));
const DAY = 86400;

export const idClock = (id) => Number(((BigInt(id) >> 22n) + 1292780000000n) / 1000n);
export const yearInChina = (seconds) => new Date((seconds + 28800) * 1000).getUTCFullYear();

/** @returns {{ at: number, year: number } | null} 推算的发布时间（秒）和北京时间的年份；推算不了返回 null */
export function dateAnswer(id, now = Date.now() / 1000) {
  if (!/^\d{1,20}$/u.test(String(id))) return null;
  if (String(id).length >= 18) {
    const at = idClock(id);
    if (at < table.clockFirst - 30 * DAY || at > now + DAY) return null;
    return { at, year: yearInChina(at) };
  }
  const key = BigInt(id);
  let lo = 0;
  let hi = anchors.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (anchors[mid].key < key) lo = mid + 1;
    else hi = mid;
  }
  const before = anchors[lo - 1];
  const after = anchors[lo];
  // 比最早的参照还早、或比最晚的参照还晚：贴着最近的那条参照
  const at = before && after
    ? (after.key === before.key ? before.t : before.t + ((after.t - before.t) * Number(key - before.key)) / Number(after.key - before.key))
    : (before ?? after).t;
  return { at: Math.round(at), year: yearInChina(at) };
}
