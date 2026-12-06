// 实时生成的实测：对一道已人工整理过的题，真实地跑一遍「采集 → 分类表 → 标注 → 复核 → 转折点」，
// 记录每步用时、token 和花费，并把 AI 标的立场和人工整理的立场对比（只比两边都有的回答）。
//
// 用法（密钥只放环境变量，不要写进文件）：
//   ZHIHU_CLI=<知乎命令行工具路径> LIVEGEN_DEEPSEEK_KEY=... node validation/livegen-bench.mjs <题目编号> [回答列表页数=4] [搜索次数上限=8]
//   模型接口和模型名用 LIVEGEN_DEEPSEEK_BASE / LIVEGEN_DEEPSEEK_MODEL 指定（见 server/livegen/llm.mjs）
//   只测备用模型：不设 DeepSeek 密钥，改设 LIVEGEN_GLM_KEY、LIVEGEN_GLM_MODEL（和 LIVEGEN_GLM_BASE）
// 例：node validation/livegen-bench.mjs coder-35
// 每次运行消耗：「问题发现」额度 = 回答列表页数（每天共 100），「知乎搜索」额度 ≤ 搜索次数上限。
//
// 输出：终端打印摘要；validation/livegen-bench/<题目编号>-<模型>.json 只存统计、标签和不超过 60 字的金句，不存回答正文。
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { galaxyTopics } from '../server/data/galaxy-topics.mjs';
import { timelines } from '../server/timeline.mjs';
import { collectQuestion, zhihuCli } from '../server/livegen/collect.mjs';
import { createLLM, Ledger } from '../server/livegen/llm.mjs';
import { designSchema, labelAnswers, reviewLabels, summarizeExcluded, writeStory } from '../server/livegen/pipeline.mjs';
import { termCandidates, yearStats } from '../server/livegen/assemble.mjs';

const [topicId, pages = '4', searchBudget = '8'] = process.argv.slice(2);
const def = galaxyTopics.find((t) => t.id === topicId);
const manual = timelines.get(topicId);
if (!def || !manual) throw new Error(`没有这道题：${topicId}。可选：${galaxyTopics.map((t) => t.id).join(' ')}`);
if (!process.env.ZHIHU_CLI) throw new Error('需要 ZHIHU_CLI 环境变量');

const ledger = new Ledger(join(tmpdir(), 'zt-livegen-bench-ledger.json'), Number(process.env.LIVEGEN_DAILY_YUAN ?? 20));
const llm = createLLM({ ledger, maxJobYuan: Number(process.env.LIVEGEN_JOB_YUAN ?? 3) }); // 单次实测的花费硬上限，默认 3 元
const model = llm.available[0];
if (!model) throw new Error('没有可用的模型：设 LIVEGEN_DEEPSEEK_KEY，或 LIVEGEN_GLM_KEY + LIVEGEN_GLM_MODEL');

const seconds = {};
const spent = {};
async function stage(name, fn) {
  const t0 = Date.now();
  const before = { tokens: llm.usage.prompt + llm.usage.completion, yuan: llm.usage.yuan };
  process.stdout.write(`${name}…`);
  const out = await fn();
  seconds[name] = Math.round((Date.now() - t0) / 100) / 10;
  spent[name] = { tokens: llm.usage.prompt + llm.usage.completion - before.tokens, yuan: Number((llm.usage.yuan - before.yuan).toFixed(4)) };
  console.log(` ${seconds[name]} 秒`);
  return out;
}

const manualAnswers = Object.values(manual.answers).filter((a) => a.stance);
const manualById = new Map(manualAnswers.map((a) => [a.id, a]));

// 1. 采集（真实调用知乎搜索）
const collected = await stage('采集', () => collectQuestion({ questionId: def.questionId, title: def.title }, { cli: zhihuCli(process.env.ZHIHU_CLI), pages: Number(pages), searchBudget: Number(searchBudget) }));
if (collected.answers.length < 30) console.log(`注意：只采到 ${collected.answers.length} 条，线上入口要求至少 30 条才会继续`);
const texts = new Map(collected.answers.map((a) => [a.id, a.text]));

// 2. 分类表：让模型自己设计一份，只打印出来对照；标注用人工整理的分类表，才能和人工标签逐条比
const proposed = await stage('分类表', () => designSchema(llm, def.title, collected.answers));
const fixedDef = { title: def.title, stances: def.stances, reasons: def.reasons, guide: def.guide ?? '' };

// 3. 标注 + 4. 复核
const labeled = await stage('标注', () => labelAnswers(llm, fixedDef, collected.answers));
const reviewed = await stage('复核', () => reviewLabels(llm, fixedDef, labeled.samples));

// 5. 转折点、金句、时代词
const candidates = termCandidates(reviewed.samples, (id) => texts.get(id), def.title);
const story = await stage('转折点', () => writeStory(llm, fixedDef, reviewed.samples, yearStats(fixedDef, reviewed.samples), candidates));

// 和人工标签对比
function compare(samples) {
  const keys = def.stances.map((s) => s.key);
  const confusion = Object.fromEntries(keys.map((k) => [k, Object.fromEntries(keys.map((j) => [j, 0]))]));
  let n = 0;
  let agree = 0;
  let reasonAgree = 0;
  for (const s of samples) {
    const m = manualById.get(s.id);
    if (!m) continue;
    n++;
    if (m.stance === s.stance) agree++;
    if (m.stance === s.stance && m.reason === s.reason) reasonAgree++;
    if (confusion[m.stance]?.[s.stance] !== undefined) confusion[m.stance][s.stance]++;
  }
  return { overlap: n, stanceAgree: n ? Number((agree / n).toFixed(3)) : null, reasonAgree: n ? Number((reasonAgree / n).toFixed(3)) : null, confusion_manualRows_aiCols: confusion };
}
// 推算的年份和人工数据里的年份是否一致（只比两边都有的回答）
function yearAgree(answers) {
  const both = answers.filter((a) => manualById.has(a.id));
  return both.length ? Number((both.filter((a) => manualById.get(a.id).year === a.year).length / both.length).toFixed(3)) : null;
}
function lengthStats(answers) {
  const l = answers.map((a) => [...a.text].length).sort((x, y) => x - y);
  return l.length ? { min: l[0], median: l[l.length >> 1], max: l.at(-1) } : null;
}
const excludedButManual = labeled.excluded.filter((e) => manualById.has(e.id)).length;

const report = {
  topicId, model, modelName: process.env[`LIVEGEN_${model.toUpperCase()}_MODEL`] ?? null, listPages: Number(pages), searchBudget: Number(searchBudget),
  seconds: { ...seconds, total: Math.round(Object.values(seconds).reduce((a, b) => a + b, 0)) },
  spent, usage: { tokens: llm.usage.prompt + llm.usage.completion, reasoningTokens: llm.usage.reasoning, truncatedReplies: llm.usage.truncated, thinkingParamRejected: llm.usage.thinkingParamRejected, yuan: Number(llm.usage.yuan.toFixed(4)), calls: llm.usage.calls, provider: llm.usage.provider },
  collect: {
    listCalls: collected.listCalls, searchCalls: collected.searchCalls, questionAnswers: collected.questionTotal, listed: collected.listed, undated: collected.undated,
    answers: collected.answers.length, exactDates: collected.answers.filter((a) => a.dateSource === 'created').length,
    overlapWithManual: collected.answers.filter((a) => manualById.has(a.id)).length, yearAgreeWithManual: yearAgree(collected.answers),
    textLength: lengthStats(collected.answers), perYear: Object.fromEntries(Object.entries(Object.groupBy(collected.answers, (a) => a.year)).map(([y, l]) => [y, l.length])),
    stoppedAtCode: collected.stopped,
  },
  label: { kept: labeled.samples.length, excluded: labeled.excluded.length, excludedButManuallyLabeled: excludedButManual, excludedWhy: summarizeExcluded(labeled.excluded), ...compare(labeled.samples) },
  review: { kept: reviewed.samples.length, ...reviewed.audit, ...compare(reviewed.samples) },
  proposedSchema: { shortTitle: proposed.shortTitle, stances: proposed.stances.map((s) => `${s.label}（${s.tone}）`), reasons: proposed.reasons.map((r) => r.label) },
  manualSchema: { stances: def.stances.map((s) => s.label) },
  story: {
    headline: story.headline,
    turningPoints: story.turningPoints.map((p) => `${p.year} ${p.title}`),
    gold: story.goldPicks.map((g) => g.text),
    terms: story.termPicks ?? null,
  },
};

console.log(JSON.stringify(report, null, 2));
const dir = fileURLToPath(new URL('./livegen-bench/', import.meta.url));
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${topicId}-${model}.json`), `${JSON.stringify(report, null, 2)}\n`);
