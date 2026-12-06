// 实时生成 · 任务调度：提交 → 采集 → 设计分类表 → 逐条标注 → 自动复核 → 写转折点 → 组装 → 保存。
// 全站同一时间只跑一个任务，其余排队；同一道题生成过就直接用缓存，不再花钱。
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { generatedCase } from '../timeline.mjs';
import { cleanTitle, collectQuestion, questionIdOf, resolveQuestion, titleSimilarity } from './collect.mjs';
import { designSchema, labelAnswers, reviewLabels, writeStory } from './pipeline.mjs';
import { assemble, termCandidates, yearStats } from './assemble.mjs';

export const STAGES = [
  ['collect', '读这道题下的回答'],
  ['schema', '设计立场分类表'],
  ['label', '逐条标立场和理由'],
  ['review', '复核反话和概括'],
  ['story', '找转折点，挑金句'],
  ['assemble', '统计占比，画出长河'],
];

/**
 * @param {object} o
 * @param {string} o.dataDir  生成结果和账本存放的目录
 * @param {Function} [o.cli]  知乎命令行调用（collect.mjs 的 zhihuCli），演示模式下不需要
 * @param {Function} o.makeLLM 每个任务新建一个模型调用器（llm.mjs 的 createLLM）
 * @param {object} [o.steps]  覆盖各步实现（演示模式用）
 * @param {Map<string, { topicId: string, title: string }>} [o.known] 已经人工整理过的题：问题编号 → 话题编号和标题。提交这些题时直接打开整理好的那一页，不重新生成
 * @param {Function} [o.onGenerate] 确认是一道新题、马上开始读回答时调用（多条知乎凭证时用来换到额度最多的那条）
 * @param {Function} [o.onRefund] 任务没有真的生成（题目已有时间长河，或没找到题目）时调用，把占用的每日名额还回去
 */
export function createGenerator({ dataDir, cli, makeLLM, steps = {}, listPages = 4, searchBudget = 8, listQuota, known = new Map(), onRefund = () => {}, onGenerate = () => {}, minAnswers = 30, minSamples = 20 }) {
  mkdirSync(dataDir, { recursive: true });
  const store = new Map(); // topicId → { timeline, summary }
  const jobs = new Map();
  const queue = [];
  let running = null;

  const register = ({ definition, data }) => {
    const built = generatedCase({ ...definition, title: cleanTitle(definition.title) }, data); // 早先生成的题标题里可能带「 - 知乎」
    store.set(built.summary.id, built);
    return built;
  };
  for (const file of existsSync(dataDir) ? readdirSync(dataDir) : []) {
    if (!/^live-\d+\.json$/u.test(file)) continue;
    try {
      register(JSON.parse(readFileSync(join(dataDir, file), 'utf8')));
    } catch (error) {
      console.error(`跳过无法读取的生成结果 ${file}：${error.message}`);
    }
  }

  const S = {
    resolve: (title) => resolveQuestion(title, { cli }),
    collect: (q, onProgress) => collectQuestion(q, { cli, pages: listPages, searchBudget, quota: listQuota, onProgress }),
    schema: (llm, title, answers) => designSchema(llm, title, answers),
    label: (llm, def, answers, onProgress) => labelAnswers(llm, def, answers, { onProgress }),
    review: (llm, def, samples, onProgress) => reviewLabels(llm, def, samples, { onProgress }),
    story: (llm, def, samples, candidates) => writeStory(llm, def, samples, yearStats(def, samples), candidates),
    ...steps,
  };

  function publicJob(job) {
    const { id, questionId, title, state, stage, progress, events, topicId, error, position, startedAt, finishedAt, reused } = job;
    return { id, questionId, title, state, stage, stages: STAGES, progress, events: events.slice(-40), topicId, error, reused, position: state === 'queued' ? queue.indexOf(job) + 1 : undefined, startedAt, finishedAt, usage: job.llm?.usage };
  }

  async function run(job) {
    const say = (stage, text, extra = {}) => {
      job.stage = stage;
      job.events.push({ at: Date.now(), stage, text, ...extra });
    };
    try {
      job.state = 'running';
      job.startedAt = Date.now();
      // 0. 只给了标题：先在知乎上找到这道题，并换成知乎上的原标题
      if (!job.questionId) {
        say('collect', '在知乎上找这道题');
        const hit = await S.resolve(job.title);
        job.questionId = hit.questionId;
        job.title = hit.title;
        say('collect', `找到了：${hit.title}`);
      }
      // 这道题已经有时间长河（人工整理过，或刚被别人生成）：直接打开，不再生成
      const existing = existingTopic(job.questionId);
      if (existing) {
        job.topicId = existing;
        job.reused = true;
        job.state = 'done';
        say('done', '这道题已经有时间长河了');
        onRefund(job.meta);
        return;
      }
      job.resolved = true;
      onGenerate(job.meta);
      job.llm = makeLLM();
      // 1. 采集
      say('collect', '开始读这道题的回答');
      const collected = await S.collect({ questionId: job.questionId, title: job.title, fromYear: job.fromYear }, (p) => {
        job.progress.collect = p;
        if (p.fresh) say('collect', `${p.label}：${p.fresh} 条新回答，共 ${p.total} 条`);
      });
      if (collected.stopped) say('collect', `接口提示额度或频率受限，先用已找到的 ${collected.answers.length} 条`);
      if (collected.answers.length < minAnswers) throw new Error(`这道题能读到的回答太少（${collected.answers.length} 条），生成不了时间长河`);
      const texts = new Map(collected.answers.map((a) => [a.id, a.text]));
      // 2. 分类表
      say('schema', `读 ${Math.min(40, collected.answers.length)} 条回答，设计分类表`);
      const schema = await S.schema(job.llm, job.title, collected.answers);
      job.progress.schema = schema;
      say('schema', `分出三种立场：${schema.stances.map((s) => s.label).join(' / ')}`);
      const def = { title: job.title, ...schema };
      // 3. 标注
      const labeled = await S.label(job.llm, def, collected.answers, (p) => {
        job.progress.label = p;
        for (const s of p.latest ?? []) say('label', `${s.year} 年：「${s.quote.slice(0, 40)}」`, { stance: s.stance });
      });
      // 4. 复核
      say('review', `复核 ${labeled.samples.length} 条`);
      const reviewed = await S.review(job.llm, def, labeled.samples, (p) => (job.progress.review = p));
      if (reviewed.samples.length < minSamples) throw new Error(`能确定立场的回答太少（${reviewed.samples.length} 条），生成不了时间长河`);
      say('review', `保留 ${reviewed.samples.length} 条，改标或剔除 ${reviewed.audit.adjudicated} 条`);
      // 5. 转折点与金句
      say('story', '找转折点，挑金句和时代词汇');
      const textOf = (id) => texts.get(id);
      const candidates = termCandidates(reviewed.samples, textOf, job.title);
      const story = await S.story(job.llm, def, reviewed.samples, candidates);
      // 6. 组装并保存（只存摘句和统计，不存正文）
      say('assemble', '统计占比，画出长河');
      const { definition, data } = assemble({
        questionId: job.questionId, title: job.title, schema, samples: reviewed.samples,
        excluded: [...labeled.excluded, ...reviewed.dropped], story, audit: reviewed.audit, textOf, candidates,
        generated: { at: new Date().toISOString(), listCalls: collected.listCalls ?? 0, searchCalls: collected.searchCalls ?? collected.calls, collectedAnswers: collected.answers.length, questionAnswers: collected.questionTotal ?? null, models: job.llm.usage?.provider ?? {} },
      });
      const built = register({ definition, data }); // 先确认能组装成话题页，再写入缓存
      writeFileSync(join(dataDir, `live-${job.questionId}.json`), JSON.stringify({ definition, data }));
      job.topicId = built.summary.id;
      job.state = 'done';
      say('done', '完成');
    } catch (error) {
      job.state = 'failed';
      job.error = error.name === 'BudgetError' ? error.message : error.message || '生成失败';
      say('failed', job.error);
      if (!job.resolved) onRefund(job.meta); // 连题目都没找到：不占每日名额
    } finally {
      job.finishedAt = Date.now();
      job.llm = job.llm && { usage: job.llm.usage };
      running = null;
      const next = queue.shift();
      if (next) {
        running = next;
        run(next);
      }
    }
  }

  const existingTopic = (questionId) => known.get(questionId)?.topicId ?? (store.has(`live-${questionId}`) ? `live-${questionId}` : null);
  /** 标题和已有的题（人工整理的、生成过的）几乎一样时，直接认出来，不用去知乎搜 */
  function topicByTitle(title) {
    const all = [...[...known.values()].map((k) => [k.topicId, k.title]), ...[...store.values()].map((b) => [b.summary.id, b.summary.title])];
    return all.find(([, t]) => titleSimilarity(title, t) >= 0.95)?.[0] ?? null;
  }

  return {
    store,
    /**
     * 提交一道题：输入这道题的完整标题（也可以连同问题链接一起给）。
     * 已有时间长河的直接返回 topicId；否则建一个任务返回 jobId（新建的带 fresh: true）。meta 原样带给 onRefund。
     * deny：今天不能再新建任务的原因（访客自己的名额用完、全站名额用完……）。给了就只允许打开已有的，新题会带着这句话被拒绝。
     */
    submit({ title, url, fromYear, meta }, { deny = null } = {}) {
      const text = `${title ?? ''} ${url ?? ''}`;
      const questionId = questionIdOf(text) ?? null; // 输入里带了问题链接就用它，省一次搜索
      const typed = cleanTitle(String(title ?? '').replace(/https?:\/\/\S+/gu, ' ').replace(/\s+/gu, ' '));
      if ([...typed].length < 4) throw Object.assign(new Error(questionId ? '只有链接读不到题目，请把这道题的完整标题也贴上' : '请输入这道知乎问题的完整标题，可以从问题页复制'), { status: 400 });
      if ([...typed].length > 120) throw Object.assign(new Error('标题太长了，请只贴问题的标题'), { status: 400 });
      const ready = (questionId && existingTopic(questionId)) || topicByTitle(typed);
      if (ready) return { topicId: ready };
      const same = (j) => ['queued', 'running'].includes(j.state) && (questionId ? j.questionId === questionId : titleSimilarity(j.title, typed) >= 0.95);
      const active = [...jobs.values()].find(same);
      if (active) return { jobId: active.id };
      if (deny) throw Object.assign(new Error(deny), { status: 429 });
      const job = { id: randomUUID(), questionId, title: typed, fromYear: Number(fromYear) || undefined, meta, state: 'queued', stage: null, progress: {}, events: [] };
      jobs.set(job.id, job);
      if (running) queue.push(job);
      else {
        running = job;
        run(job);
      }
      return { jobId: job.id, fresh: true };
    },
    job: (id) => (jobs.has(id) ? publicJob(jobs.get(id)) : null),
    recent: () => [...store.values()].map((b) => b.summary).sort((a, b) => String(b.generated?.at).localeCompare(String(a.generated?.at))),
  };
}
