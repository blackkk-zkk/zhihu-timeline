// 校验 server/data/ranked-additions.json（补标并入样本的回答）和 ranked-excluded.json（看过但归不了类的回答）。
// 用法：node validation/check-additions.mjs [server 目录]
// 硬性错误直接失败；每题的条数、low 占比、新摘句数汇总成表。
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const server = resolve(process.argv[2] ?? fileURLToPath(new URL('../server/', import.meta.url)));
const load = (name) => JSON.parse(readFileSync(resolve(server, 'data', name), 'utf8'));
const { casebook } = await import(pathToFileURL(resolve(server, 'data/cases.mjs')));
const { galaxyTopics } = await import(pathToFileURL(resolve(server, 'data/galaxy-topics.mjs')));
const additions = load('ranked-additions.json');
const excluded = existsSync(resolve(server, 'data/ranked-excluded.json')) ? load('ranked-excluded.json') : {};
const refresh = load('refresh-samples.json');
const galaxy = load('galaxy-topics.json');
const galaxySamples = load('galaxy-samples.json');
const expanded = load('expanded-samples.json');

const defs = new Map([...casebook, ...galaxyTopics].map((d) => [d.id, d]));
const size = (text) => [...text].length;
const confidence = new Set(['high', 'medium', 'low']);
const yearInChina = (s) => new Date((s + 8 * 3600) * 1000).getUTCFullYear();

// 已经标注过的回答：D7、原题精选与扩充、galaxy-topics.mjs 的 include
function labeledIds(def) {
  return new Set([
    ...(galaxy.topics[def.id]?.samples ?? []).map((r) => r.id),
    ...(def.answers ?? []).map((r) => r.id),
    ...(expanded.samples[def.id] ?? []).map((r) => r.id),
    ...(def.include ?? []).map((r) => r.id),
  ]);
}
// 仓库里能看到的摘录：用来判断摘句是不是能在仓库里核对（看不到的只计数）
function visibleText(def, id) {
  const fromGalaxy = Object.values(galaxySamples.questions[def.questionId]?.years ?? {}).flatMap((y) => y.samples).find((r) => r.id === id)?.quote;
  const fromRefresh = refresh.questions[def.questionId]?.additions.find((r) => r.id === id)?.quote;
  return [fromGalaxy, fromRefresh].filter(Boolean);
}

const table = [];
const seen = new Set();
for (const id of new Set([...Object.keys(additions), ...Object.keys(excluded)])) {
  const def = defs.get(id);
  assert.ok(def, `没有这道题：${id}`);
  const records = new Map((refresh.questions[def.questionId]?.additions ?? []).map((r) => [r.id, r]));
  const meta = refresh.questions[def.questionId]?.metadata ?? {};
  const before = labeledIds(def);
  const stances = new Set(def.stances.map((s) => s.key));
  const reasons = new Map(def.reasons.map((r) => [r.key, r.stance]));
  let low = 0;
  let fresh = 0;
  for (const row of additions[id] ?? []) {
    const where = `${id} ${row.id}`;
    assert.ok(!seen.has(row.id), `${where}: 重复`);
    seen.add(row.id);
    assert.ok(records.has(row.id), `${where}: 不在已采集的回答里`);
    assert.ok(!before.has(row.id), `${where}: 已经标注过`);
    const year = meta[row.id]?.createdAt ? yearInChina(meta[row.id].createdAt) : records.get(row.id).year;
    assert.equal(row.year, year, `${where}: 年份和采集记录不一致`);
    assert.ok(stances.has(row.stance) && reasons.get(row.reason) === row.stance, `${where}: 立场 / 理由不在分类表里`);
    assert.ok(typeof row.quote === 'string' && size(row.quote) >= 4 && size(row.quote) <= 120, `${where}: 摘句为空或超过 120 字`);
    assert.ok(typeof row.gist === 'string' && size(row.gist) >= 4 && size(row.gist) <= 30, `${where}: 观点概括为空或超过 30 字`);
    assert.ok(confidence.has(row.gistConfidence), `${where}: gistConfidence`);
    assert.ok(row.labelConfidence === undefined || confidence.has(row.labelConfidence), `${where}: labelConfidence`);
    assert.equal(row.labelSource, 'summary', `${where}: labelSource`);
    if (row.labelConfidence === 'low') low += 1;
    if (!visibleText(def, row.id).some((text) => text.includes(row.quote) || row.quote.includes(text))) fresh += 1;
  }
  for (const row of excluded[id] ?? []) {
    const where = `${id} ${row.id}`;
    assert.ok(!seen.has(row.id), `${where}: 既补标又排除，或重复`);
    seen.add(row.id);
    assert.ok(records.has(row.id), `${where}: 不在已采集的回答里`);
    assert.ok(typeof row.why === 'string' && size(row.why) >= 4 && size(row.why) <= 100, `${where}: 排除原因为空或超过 100 字`);
  }
  const n = (additions[id] ?? []).length;
  table.push({ id, 补标: n, 排除: (excluded[id] ?? []).length, low: n ? `${Math.round((100 * low) / n)}%` : '-', 新摘句: fresh });
}
console.table(table);
console.log(`合计补标 ${table.reduce((a, r) => a + r.补标, 0)} 条，排除 ${table.reduce((a, r) => a + r.排除, 0)} 条`);
