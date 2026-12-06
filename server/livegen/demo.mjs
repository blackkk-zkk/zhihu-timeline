// 实时生成 · 演示模式：不调知乎接口、不调模型，用已经整理好的 26 道题模拟整个过程（含逐步进度），
// 只用于本地开发前端和联调。由环境变量 LIVEGEN_MODE=demo 打开，线上不要开。
import { galaxyTopics } from '../data/galaxy-topics.mjs';
import { casebook } from '../data/cases.mjs';
import { timelines } from '../timeline.mjs';
import { titleSimilarity } from './collect.mjs';
import { stanceByYear } from './pipeline.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function source(questionId) {
  const def = [...galaxyTopics, ...casebook].find((d) => d.questionId === questionId);
  if (!def) throw new Error('演示模式只能用已整理的 26 道题的链接');
  return { def, timeline: timelines.get(def.id) };
}

export function demoSteps({ speed = 1 } = {}) {
  const t = (ms) => wait(ms / speed);
  return {
    async resolve(title) {
      await t(600);
      const best = [...galaxyTopics, ...casebook].map((d) => ({ d, score: titleSimilarity(title, d.title) })).sort((a, b) => b.score - a.score)[0];
      if (!best || best.score < 0.6) throw new Error('演示模式只能用已整理的 26 道题的标题');
      return { questionId: best.d.questionId, title: best.d.title };
    },
    async collect(q, onProgress) {
      const { timeline } = source(q.questionId);
      const all = Object.values(timeline.answers).filter((a) => a.createdAt && a.quote);
      const years = [...new Set(all.map((a) => a.year))].sort((a, b) => b - a);
      const answers = [];
      let calls = 0;
      for (const y of [null, ...years]) {
        await t(350);
        calls++;
        const fresh = all.filter((a) => (y === null ? a.voteup > 500 : a.year === y)).slice(0, 15).filter((a) => !answers.some((x) => x.id === a.id));
        const sec = (v) => (v ? Math.round(Date.parse(v) / 1000) : null); // 话题页里的时间是日期字符串，采集结果用秒
        answers.push(...fresh.map((a) => ({ id: a.id, createdAt: sec(a.createdAt), editedAt: sec(a.editedAt), year: a.year, voteup: a.voteup ?? null, text: `${a.gist ?? ''}。${a.quote}` })));
        const byYear = {};
        for (const a of answers) byYear[a.year] = (byYear[a.year] ?? 0) + 1;
        onProgress({ stage: 'collect', calls, label: y ? `搜索「${q.title} ${y}年」` : '回答列表第 1 页', fresh: fresh.length, total: answers.length, byYear, questionTotal: all.length });
      }
      return { questionId: q.questionId, answers, calls, listCalls: 1, searchCalls: calls - 1, questionTotal: all.length, stopped: null };
    },
    async schema(llm, title, answers) {
      await t(1500);
      const { def } = source(findQid(answers));
      return { shortTitle: def.shortTitle, stances: def.stances, reasons: def.reasons, guide: def.guide ?? '' };
    },
    async label(llm, def, answers, onProgress) {
      const { timeline } = source(findQid(answers));
      const samples = [];
      for (let i = 0; i < answers.length; i += 10) {
        await t(400);
        for (const a of answers.slice(i, i + 10)) {
          const ref = timeline.answers[a.id];
          samples.push({ id: a.id, year: a.year, createdAt: a.createdAt, editedAt: a.editedAt, dateSource: 'created', voteup: a.voteup, textKind: 'excerpt', textLength: null, sourceKind: 'summary', excerptLength: a.text.length, quote: ref.quote, goldCandidates: [], stance: ref.stance, reason: ref.reason, labelConfidence: 'high', labelSource: 'summary', gist: ref.gist ?? ref.quote.slice(0, 20), gistConfidence: 'medium' });
        }
        onProgress({ stage: 'label', done: Math.min(i + 10, answers.length), total: answers.length, kept: samples.length, excluded: 0, byYear: stanceByYear(samples), latest: samples.slice(Math.max(i, samples.length - 2)).map((s) => ({ year: s.year, quote: s.quote, stance: s.stance })) });
      }
      return { samples, excluded: [] };
    },
    async review(llm, def, samples, onProgress) {
      await t(1200);
      onProgress({ stage: 'review', done: samples.length, total: samples.length, agree: samples.length, flipped: 0, dropped: 0 });
      return { samples, dropped: [], audit: { secondPass: samples.length, agree: samples.length, adjudicated: 0 } };
    },
    async story(llm, def, samples) {
      await t(1200);
      const { timeline } = source(findQid(samples));
      const quoteOf = new Map(samples.map((s) => [s.id, s.quote]));
      const byYear = Object.groupBy(samples, (s) => s.year);
      return {
        headline: timeline.spotlight?.summary ?? '',
        turningPoints: timeline.turningPoints.map((p) => ({ ...p, evidence: (byYear[p.year] ?? []).slice(0, 2).map((s) => s.id) })).filter((p) => p.evidence.length >= 2),
        goldPicks: (timeline.goldQuotes ?? []).filter((g) => quoteOf.get(g.answerId)?.includes(g.text)).slice(0, 6).map((g, i) => ({ answerId: g.answerId, text: g.text, note: g.note ?? `${g.year} 年`, featured: i === 0 })),
      };
    },
  };
}

// 演示模式下从回答编号反查是哪道题
const owner = new Map();
for (const [, t] of timelines) for (const id of Object.keys(t.answers)) owner.set(id, t.topic.questions[0].id);
function findQid(list) {
  return owner.get(list[0]?.id) ?? '';
}
