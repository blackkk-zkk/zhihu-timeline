// 校验 server/data/galaxy-topics.json（D7 逐条重标版）。
// 用法：node validation/check-galaxy-topics.mjs [数据文件] [server 目录]
// 只校验文件里已有的话题（可以分批交付）；dark 话题不应出现。
// 硬性错误直接失败；软性指标（排除率、low 占比、新摘候选句、抽查一致率）汇总成表输出。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [dataFile, serverDir] = process.argv.slice(2);
const server = resolve(serverDir ?? fileURLToPath(new URL('../server/', import.meta.url)));
const { galaxyTopics, autoPeriods, mergedPeriods, periodKey } = await import(
  pathToFileURL(resolve(server, 'data/galaxy-topics.mjs'))
);
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const data = read(dataFile ?? resolve(server, 'data/galaxy-topics.json'));
const source = read(resolve(server, 'data/galaxy-samples.json'));

assert.equal(data.yearCap, 50);
assert.ok(Number.isFinite(Date.parse(data.generatedAt)));
assert.deepEqual(Object.keys(data).sort(), ['generatedAt', 'topics', 'yearCap']);

const byId = new Map(galaxyTopics.map((t) => [t.id, t]));
const sampleKeys = new Set(['id', 'year', 'createdAt', 'editedAt', 'dateSource', 'voteup',
  'textKind', 'textLength', 'sourceKind', 'excerptLength', 'quote', 'goldCandidates',
  'stance', 'reason', 'labelConfidence', 'labelSource', 'gist', 'gistConfidence']);
const fixedKeys = ['id', 'year', 'createdAt', 'editedAt', 'dateSource', 'voteup', 'textKind',
  'textLength', 'sourceKind', 'excerptLength'];
const confidence = new Set(['high', 'medium', 'low']);
const size = (text) => [...text].length;
function bounded(text, max, what) {
  assert.ok(typeof text === 'string' && text.trim().length > 0 && size(text) <= max, `${what}: 空或超过 ${max} 字`);
}
function distinct(list, what) { assert.equal(new Set(list).size, list.length, `${what}: 有重复`); }

function checkTerms(terms, samples, start, end, where) {
  distinct(terms.map((row) => row.term), where);
  assert.ok(terms.length <= 8, `${where}: 词超过 8 个`);
  for (const row of terms) {
    bounded(row.term, 6, `${where} 词`);
    assert.ok(size(row.term) >= 2 && Number.isSafeInteger(row.answers) && row.answers >= 3
      && Number.isFinite(row.lift) && row.lift >= 1.25, `${where}: ${row.term} 指标不合格`);
    assert.equal(row.evidence.length, 2, `${where}: ${row.term} 证据不是 2 条`);
    distinct(row.evidence, `${where} 证据`);
    for (const id of row.evidence) {
      const sample = samples.get(id);
      assert.ok(sample && sample.year >= start && sample.year <= end, `${where}: 证据年份不对 ${id}`);
      assert.ok(sample.quote?.includes(row.term) || row.evidenceExcerpts?.[id]?.includes(row.term),
        `${where}: 证据里没有「${row.term}」 ${id}`);
    }
    for (const [id, excerpt] of Object.entries(row.evidenceExcerpts ?? {})) {
      bounded(excerpt, 120, `${where} 证据摘句`);
      assert.ok(row.evidence.includes(id));
    }
  }
}

const table = [];
for (const [id, entry] of Object.entries(data.topics)) {
  const topic = byId.get(id);
  assert.ok(topic, `表里没有话题 ${id}`);
  assert.ok(!topic.dark, `${id} 是暗星，不该交付`);
  assert.equal(entry.questionId, topic.questionId, id);
  const original = new Map(Object.values(source.questions[topic.questionId].years)
    .flatMap((year) => year.samples).map((row) => [row.id, row]));
  assert.equal(entry.samples.length + entry.excluded.length, original.size, `${id}: 收录 + 排除 ≠ 样本总数`);
  distinct([...entry.samples, ...entry.excluded].map((row) => row.id), id);
  for (const row of entry.excluded) {
    assert.ok(original.has(row.id), `${id}: 排除了不存在的回答 ${row.id}`);
    bounded(row.why, 100, `${id} 排除原因`);
  }

  const reasons = new Map(topic.reasons.map((reason) => [reason.key, reason.stance]));
  const stances = new Set(topic.stances.map((item) => item.key));
  const samples = new Map(entry.samples.map((row) => [row.id, row]));
  const years = new Map();
  let low = 0;
  let fresh = 0;
  for (const row of samples.values()) {
    const base = original.get(row.id);
    assert.ok(base, `${id}: 未知回答 ${row.id}`);
    assert.ok(Object.keys(row).every((key) => sampleKeys.has(key)), `${id}: 多余字段 ${row.id}`);
    for (const key of fixedKeys) assert.equal(row[key], base[key] ?? null, `${id}: ${row.id} 的 ${key} 被改动`);
    assert.ok(stances.has(row.stance) && reasons.get(row.reason) === row.stance, `${id}: 标签不在表里 ${row.id}`);
    assert.ok(confidence.has(row.labelConfidence) && row.labelSource === 'summary', `${id}: 置信度/来源 ${row.id}`);
    bounded(row.quote, 120, `${id} quote ${row.id}`);
    for (const quote of row.goldCandidates) {
      bounded(quote, 60, `${id} 候选摘句`);
      // 逐条重标时可以从完整摘要里新摘候选句（仓库里看不到全文，只计数）
      if (!base.goldCandidates?.includes(quote)) fresh += 1;
    }
    bounded(row.gist, 30, `${id} gist ${row.id}`);
    assert.ok(confidence.has(row.gistConfidence), `${id}: gistConfidence ${row.id}`);
    if (row.labelConfidence === 'low') low += 1;
    years.set(row.year, (years.get(row.year) ?? 0) + 1);
  }
  assert.ok([...years.values()].every((n) => n <= data.yearCap), `${id}: 某年超过 yearCap`);

  const ys = entry.samples.map((row) => row.year);
  const periods = mergedPeriods(ys, topic.periods ?? autoPeriods(Math.min(...ys), Math.max(...ys)));
  assert.deepEqual(Object.keys(entry.periodTerms).sort(), periods.map(periodKey).sort(), `${id}: periodTerms 时期不对`);
  for (const period of periods) checkTerms(entry.periodTerms[periodKey(period)], samples, ...period, `${id} ${periodKey(period)}`);
  const busy = [...years].filter(([, n]) => n >= 10).map(([year]) => String(year));
  assert.deepEqual(Object.keys(entry.yearTerms).sort(), busy.sort(), `${id}: yearTerms 年份不对`);
  for (const key of busy) checkTerms(entry.yearTerms[key], samples, Number(key), Number(key), `${id} ${key}`);

  bounded(entry.headline, 40, `${id} headline`);
  assert.ok(entry.turningPoints.length >= 2 && entry.turningPoints.length <= 4, `${id}: 转折点数量`);
  distinct(entry.turningPoints.map((row) => row.year), `${id} 转折点年份`);
  for (const point of entry.turningPoints) {
    bounded(point.title, 14, `${id} 转折点标题`);
    bounded(point.detail, 60, `${id} 转折点说明`);
    assert.ok(point.evidence.length >= 2 && point.evidence.length <= 3, `${id}: ${point.year} 证据数量`);
    distinct(point.evidence, `${id} 转折点证据`);
    assert.ok(point.evidence.every((e) => samples.get(e)?.year === point.year), `${id}: ${point.year} 证据不在当年`);
  }
  assert.ok(entry.goldPicks.length >= 4 && entry.goldPicks.length <= 6, `${id}: 金句数量`);
  assert.equal(entry.goldPicks.filter((row) => row.featured === true).length, 1, `${id}: 主金句不是 1 句`);
  distinct(entry.goldPicks.map((row) => row.answerId), `${id} 金句`);
  for (const gold of entry.goldPicks) {
    const answer = samples.get(gold.answerId);
    bounded(gold.text, 60, `${id} 金句`);
    bounded(gold.note, 50, `${id} 金句注`);
    assert.ok(answer && (answer.goldCandidates.includes(gold.text) || answer.quote.includes(gold.text)),
      `${id}: 金句和原文对不上 ${gold.answerId}`);
  }

  const { secondPass, agree, adjudicated } = entry.audit ?? {};
  assert.ok(Number.isInteger(secondPass) && secondPass >= Math.min(samples.size, Math.max(15, Math.ceil(samples.size * 0.15))),
    `${id}: 二次抽查不足 15% / 15 条`);
  assert.ok(Number.isInteger(agree) && agree >= 0 && agree <= secondPass && Number.isInteger(adjudicated), `${id}: audit 字段`);
  const pct = (n, d) => `${Math.round((100 * n) / d)}%`;
  table.push({
    id, 收录: samples.size, 排除: entry.excluded.length, 排除率: pct(entry.excluded.length, original.size),
    low: pct(low, samples.size), 新候选句: fresh, 抽查一致: `${agree}/${secondPass}`, 裁决: adjudicated,
    提示: [low / samples.size > 0.2 && 'low>20%', agree / secondPass < 0.75 && '一致<75%'].filter(Boolean).join(' '),
  });
}
console.table(table);
