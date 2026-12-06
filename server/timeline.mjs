import { casebook } from './data/cases.mjs';
import expandedSamples from './data/expanded-samples.json' with { type: 'json' };
// Codex 12-04：按年高赞补标的回答（并入样本），以及同题已采集回答的时间、赞同数和短摘句
import rankedAdditions from './data/ranked-additions.json' with { type: 'json' };
import rankedExcluded from './data/ranked-excluded.json' with { type: 'json' };
import refresh from './data/refresh-samples.json' with { type: 'json' };
import galaxySamples from './data/galaxy-samples.json' with { type: 'json' };
import { goldQuotes as goldBook } from './data/gold-quotes.mjs';
import { fillerWords, termStoplist } from './data/term-stoplist.mjs';
import { ANGLE_NOTE, autoPeriods, galaxyTopics, mergedPeriods } from './data/galaxy-topics.mjs';
import { existsSync, readFileSync } from 'node:fs';

/** Codex D7 的标注结果；还没到的话题不显示。GALAXY_TOPICS_FILE 只用于本地试数据 */
const galaxyFile = process.env.GALAXY_TOPICS_FILE ?? new URL('./data/galaxy-topics.json', import.meta.url);
const galaxyData = existsSync(galaxyFile) ? JSON.parse(readFileSync(galaxyFile, 'utf8')) : { topics: {} };

const fillerSet = new Set(fillerWords);

/** 时代词汇：去掉过滤表里的泛词，保留 Codex 附的证据摘录 */
function filterTerms(caseId, groups = {}) {
  const stop = new Set(termStoplist[caseId] ?? fillerWords);
  return Object.fromEntries(
    Object.entries(groups).map(([key, list]) => {
      const kept = list.filter((term) => !stop.has(term.term));
      if (kept.length >= 3) return [key, kept];
      const back = list.filter((term) => stop.has(term.term) && !fillerSet.has(term.term)).sort((a, b) => b.lift - a.lift).slice(0, 3 - kept.length);
      return [key, [...kept, ...back]];
    }),
  );
}

/** Codex 用接口摘要逐字核对过的金句候选（D1 / D7），按回答 id 汇总 */
function goldCandidatesOf(src) {
  const map = new Map();
  const rows = [...(src.samples ?? []), ...Object.values(src.curated ?? {})];
  for (const row of rows) for (const text of row.goldCandidates ?? []) map.set(`${row.id}\u0000${text}`, true);
  return map;
}

/**
 * 时代金句：必须是展示摘句的原文子串，或者是 D1 里逐字核对过的候选之一；
 * 再算出这条回答在本批样本里当年的已知赞同排名
 */
function buildGoldQuotes(caseId, src, answers) {
  const candidates = goldCandidatesOf(src);
  return (src.gold ?? []).map(({ answerId, text, note, featured, vivid }) => {
    const answer = answers[answerId];
    if (!answer) throw new Error(`金句引用的回答不在样本里：${caseId}/${answerId}`);
    if (!answer.quote.includes(text) && !candidates.has(`${answerId}\u0000${text}`)) throw new Error(`金句既不是摘句原文，也不在核对过的候选里：${caseId}/${answerId}`);
    const peers = Object.values(answers)
      .filter(item => item.year === answer.year && typeof item.voteup === 'number')
      .sort((left, right) => right.voteup - left.voteup);
    const rank = typeof answer.voteup === 'number' ? peers.findIndex(item => item.id === answerId) + 1 : undefined;
    return { year: answer.year, answerId, text, voteup: answer.voteup, rankInYear: rank, note, featured: !!featured, vivid: !!vivid };
  });
}

const minPerBucket = 10;
const toIso = seconds => new Date(seconds * 1000).toISOString();
const yearInChina = seconds => new Date((seconds + 8 * 3600) * 1000).getUTCFullYear();

function bucket(entries, stances, from, to) {
  const items = entries.filter(item => item.year >= from && item.year <= to);
  const counts = Object.fromEntries(stances.map(({ key }) => [key, 0]));
  for (const item of items) counts[item.stance]++;
  const datedById = items.filter(item => item.dateSource === 'estimated').length;
  return {
    key: from === to ? String(from) : `${from}-${to}`,
    label: from === to ? String(from) : `${from}–${to}`,
    from, to, n: items.length, counts, estimated: datedById,
    status: items.length === 0 ? 'missing' : items.length < minPerBucket ? 'thin' : 'ok',
    reps: [...items].sort((left, right) => Number(!!left.sourceKind) - Number(!!right.sourceKind))
      .map(item => item.id),
  };
}

function comparisonPeriods(entries, stances, periods) {
  return mergedPeriods(entries.map((item) => item.year), periods, minPerBucket).map(([from, to]) => bucket(entries, stances, from, to));
}

/** 北京时间某一年的起止（Unix 秒） */
const chinaYearBounds = (year) => [Date.UTC(year, 0, 1) / 1000 - 8 * 3600, Date.UTC(year + 1, 0, 1) / 1000 - 8 * 3600 - 1];

/**
 * 每条回答的大致时间：有发布时间就用发布时间；没有的，回答编号随时间递增，
 * 用编号前后最近的两条已知时间的回答线性插值，再限制在它推算出的那一年之内。
 * 只用于在长河上按月摆放，页面仍把这类回答标为「推算」。
 */
function approxTimes(entries) {
  const anchors = entries
    .filter((item) => item.createdAt)
    .map((item) => ({ id: BigInt(item.id), t: item.createdAt }))
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const times = new Map();
  for (const item of entries) {
    if (item.createdAt ?? item.approxAt) {
      times.set(item.id, item.createdAt ?? item.approxAt); // approxAt：实时生成时已由全站参照表推算好的时间
      continue;
    }
    const id = BigInt(item.id);
    const [lo, hi] = chinaYearBounds(item.year);
    let prev;
    let next;
    for (const anchor of anchors) {
      if (anchor.id <= id) prev = anchor;
      else {
        next = anchor;
        break;
      }
    }
    // 前后都有参照：按编号插值；只有一边有参照：贴着那一边；都没有：取年中
    const t = prev && next && next.id !== prev.id
      ? prev.t + ((next.t - prev.t) * Number(id - prev.id)) / Number(next.id - prev.id)
      : (next?.t ?? prev?.t ?? (lo + hi) / 2);
    times.set(item.id, Math.round(Math.min(Math.max(t, lo), hi)));
  }
  return times;
}

const localDay = (seconds) => (seconds ? new Date((seconds + 8 * 3600) * 1000).toISOString().slice(0, 10) : undefined);

/** 推广、外链残留和脏话：这类短摘句不列出来 */
const noise = /公众号|点击链接|星标|关注我|关注微博|zhihu\.com|https?:|www\.|\.(?:com|app|cn)\b|傻逼|傻b|操你|他妈的/i;

/** 同年的其他回答：没标立场、只列出处；没有短摘句的不列 */
function otherAnswers(collection, answers, questionUrl) {
  return (collection?.additions ?? [])
    .filter((row) => row.quote && row.year != null && !Object.hasOwn(answers, row.id) && !noise.test(row.quote))
    .map((row) => {
      // 后来核实的赞同数和发布时间在 metadata 里；同一年才用它的日期
      const m = collection.metadata?.[row.id];
      const createdAt = m?.createdAt && yearInChina(m.createdAt) === row.year ? m.createdAt : row.createdAt;
      return { id: row.id, url: `${questionUrl}/answer/${row.id}`, year: row.year, date: localDay(createdAt), voteup: m?.voteup ?? row.voteup ?? undefined, quote: row.quote };
    });
}

/** galaxy-topics.mjs 里 include 的补标：从原始样本取时间等字段，摘句必须是接口摘要原文 */
function includedSamples(definition) {
  if (!definition.include?.length) return [];
  const base = new Map(Object.values(galaxySamples.questions[definition.questionId]?.years ?? {}).flatMap((y) => y.samples).map((row) => [row.id, row]));
  const extra = new Map((refresh.questions[definition.questionId]?.additions ?? []).map((row) => [row.id, row]));
  return definition.include.map((inc) => {
    const row = base.get(inc.id);
    if (!row) throw new Error(`${definition.id}: 补标的回答不在样本里 ${inc.id}`);
    if (![row.quote, extra.get(inc.id)?.quote].some((text) => text?.includes(inc.quote))) throw new Error(`${definition.id}: 补标摘句和原文对不上 ${inc.id}`);
    return {
      id: row.id, year: row.year, createdAt: row.createdAt, editedAt: row.editedAt, dateSource: row.dateSource, voteup: row.voteup,
      quote: inc.quote, goldCandidates: [], gist: inc.gist, gistConfidence: 'medium', labelConfidence: 'medium', labelSource: 'review',
      stance: inc.stance, reason: inc.reason,
    };
  });
}

/**
 * 首页「时代切片」用：这道题每一年的立场构成、和前一个有样本的年份比变了多少、当年的转折点、
 * 当年一句原话（金句，没有就用赞同最高那条回答的观点概括）和当年最特有的词。
 * shift 是两年立场构成的差异（0–1），样本少时按样本量打折，避免几条回答就造成大起大落。
 */
function yearPulse(timeline, buckets) {
  const keys = timeline.stances.map((st) => st.key);
  const shareOf = (b) => Object.fromEntries(keys.map((k) => [k, Math.round(((b.counts[k] ?? 0) / b.n) * 1000) / 1000]));
  const topTerm = (list) => [...(list ?? [])].sort((a, b) => b.lift - a.lift)[0]?.term;
  const termOf = (y) =>
    topTerm(timeline.terms.year[String(y)]) ??
    topTerm(Object.entries(timeline.terms.period).find(([key]) => { const [a, b = a] = key.split('-').map(Number); return y >= a && y <= b; })?.[1]);
  const rows = [];
  let prev;
  for (const b of buckets) {
    if (b.n < 5) continue;
    const shares = shareOf(b);
    const main = keys.reduce((m, k) => (shares[k] > shares[m] ? k : m), keys[0]);
    const row = { year: b.from, n: b.n, shares, main };
    if (prev && b.from - prev.year <= 3) {
      const tv = keys.reduce((sum, k) => sum + Math.abs(shares[k] - prev.shares[k]), 0) / 2;
      const m = Math.min(b.n, prev.n);
      row.shift = Math.round((tv * m) / (m + 10) * 1000) / 1000;
      if (m >= 10) row.delta = { from: prev.year, points: Math.round((shares[main] - prev.shares[main]) * 100) };
    }
    const turn = timeline.turningPoints.find((p) => p.year === b.from);
    if (turn) row.turning = { title: turn.title, detail: turn.detail };
    const gold = (timeline.goldQuotes ?? []).filter((g) => g.year === b.from).sort((x, y) => Number(!!y.featured) - Number(!!x.featured) || (y.voteup ?? -1) - (x.voteup ?? -1))[0];
    if (gold) row.quote = { text: gold.text, url: timeline.answers[gold.answerId]?.url, voteup: gold.voteup };
    else {
      const top = Object.values(timeline.answers).filter((a) => a.year === b.from && a.gist).sort((x, y) => (y.voteup ?? -1) - (x.voteup ?? -1))[0];
      if (top) row.gist = { text: top.gist, url: top.url };
    }
    const term = termOf(b.from);
    if (term) row.term = term;
    rows.push(row);
    prev = row;
  }
  return rows;
}

function buildCase(definition, src) {
  const { id, questionId, title, shortTitle, headline, periods, stances, turningPoints } = definition;
  const questionUrl = `https://www.zhihu.com/question/${questionId}`;
  const originalSamples = definition.answers.map(item => {
    const update = src.curated?.[item.id];
    const createdAt = update?.createdAt ?? item.createdAt;
    return {
      ...item, createdAt, editedAt: update?.editedAt ?? item.editedAt,
      voteup: update?.voteup ?? item.voteup,
      gist: update?.gist ?? item.gist, gistConfidence: update?.gistConfidence ?? item.gistConfidence,
      year: yearInChina(createdAt), dateSource: 'created',
    };
  });
  // 后来查到的准确发布时间和赞同数：同一年才替换时间，赞同数直接补
  const collection = refresh.questions[questionId];
  const entries = [...originalSamples, ...src.samples]
    .map((item) => {
      const updated = collection?.metadata[item.id];
      if (!updated) return item;
      const sameDate = yearInChina(updated.createdAt) === item.year && (!item.createdAt || Math.abs(item.createdAt - updated.createdAt) < 60);
      return {
        ...item,
        voteup: updated.voteup ?? item.voteup,
        ...(sameDate && { createdAt: updated.createdAt, dateSource: 'created', editedAt: updated.editedAt ?? item.editedAt }),
      };
    })
    .sort((left, right) => left.year - right.year || (BigInt(left.id) < BigInt(right.id) ? -1 : 1));
  const estimated = entries.filter(item => item.dateSource === 'estimated').length;
  const times = approxTimes(entries);
  const from = entries[0].year;
  const to = entries.at(-1).year;
  const answers = Object.fromEntries(entries.map(item => [item.id, {
    id: item.id,
    url: `${questionUrl}/answer/${item.id}`,
    year: item.year,
    dateSource: item.dateSource,
    createdAt: item.createdAt ? toIso(item.createdAt) : undefined,
    editedAt: item.editedAt ? toIso(item.editedAt) : undefined,
    approxAt: toIso(times.get(item.id)),
    gist: item.gist, // D3：一句话观点概括（AI 整理）
    gistConfidence: item.gistConfidence,
    sourceKind: item.sourceKind,
    quote: item.quote,
    stance: item.stance,
    reason: item.reason,
    voteup: item.voteup,
  }]));
  const year = Array.from({ length: to - from + 1 }, (_, index) => bucket(entries, stances, from + index, from + index));
  const reasons = definition.reasons.map(reason => {
    const countsByYear = {};
    for (const item of entries) {
      if (item.reason === reason.key) countsByYear[item.year] = (countsByYear[item.year] ?? 0) + 1;
    }
    return { ...reason, countsByYear };
  });

  const timeline = {
    topic: { id, title, questions: [{ id: questionId, title, url: questionUrl }] },
    spotlight: { summary: headline },
    ...(definition.generated && { generated: definition.generated }),
    stances,
    buckets: { year, period: comparisonPeriods(entries, stances, periods) },
    reasons,
    turningPoints,
    goldQuotes: buildGoldQuotes(id, src, answers),
    // D4 / D7 时代词汇：按时期 / 按年，数据没到时为空
    terms: { period: filterTerms(id, src.periodTerms), year: filterTerms(id, src.yearTerms) },
    answers,
    others: otherAnswers(collection, answers, questionUrl),
    sample: {
      total: entries.length,
      estimated,
      minPerBucket,
      dateSource: estimated ? 'mixed' : 'created',
      notes: [
        ...(src.labelNotes ?? [
          '只收录这个知乎原题下的回答，按北京时间分年。新版编号用已核对的样本校准，旧编号只在两条同年记录之间估算。',
          '精选及复核样本按内容标注。其他补充样本按摘要中的词语归类，可能漏掉答主的其他意见。',
        ]),
        `每年最多收录 ${src.yearCap} 条。占比仅描述这批样本，搜到的回答偏向容易检索和排序靠前的内容。`,
        '空档表示本次未收录。「接口摘要」来自知乎开放平台。答主可能在创建后编辑过内容。',
        '「答主观点」是 AI 根据接口摘要整理的一句话概括，金句和原文节选都是逐字摘录；判断请以原回答为准。',
        `按时期对比时，将少于 ${minPerBucket} 条的时期与相邻时期合并。按年仍可看原有明细。`,
        ...(definition.notes ?? []),
      ],
    },
    generatedAt: refresh.fetchedAt ?? src.generatedAt,
  };
  const collected = new Set([...Object.keys(answers), ...(collection?.additions ?? []).map((row) => row.id)]).size;
  const summary = {
    id, questionId, title, shortTitle, headline, tier: definition.tier, span: [from, to], total: entries.length, collected, stances,
    ...(definition.generated && { generated: definition.generated }),
    pulse: yearPulse(timeline, year),
    buckets: year.map(({ key, n, status, counts }) => ({ key, n, status, counts })),
    // 首页卡片用：本题标为 featured 的金句，没有就取赞同数最高的一句
    highlight: (() => {
      const top = timeline.goldQuotes.find((g) => g.featured)
        ?? [...timeline.goldQuotes].sort((left, right) => (right.voteup ?? -1) - (left.voteup ?? -1))[0];
      return top && { year: top.year, text: top.text, voteup: top.voteup };
    })(),
  };
  return { timeline, summary };
}

const originalSources = (id) => ({
  samples: [...(expandedSamples.samples[id] ?? []), ...(rankedAdditions[id] ?? [])],
  curated: expandedSamples.curatedMetadata?.[id],
  periodTerms: expandedSamples.periodTerms?.[id],
  yearTerms: expandedSamples.yearTerms?.[id],
  gold: goldBook[id],
  yearCap: expandedSamples.yearCap,
  generatedAt: expandedSamples.generatedAt,
});

/** 审阅时对金句的小改（galaxy-topics.mjs 的 goldFix）：换句、换主金句 */
function fixGold(picks, fix) {
  if (!fix) return picks;
  const swapped = picks.map((pick) => (fix.swap?.[pick.answerId] ? { ...fix.swap[pick.answerId], featured: pick.featured } : pick));
  return fix.featured ? swapped.map((pick) => ({ ...pick, featured: pick.answerId === fix.featured })) : swapped;
}

/** 银河里其余的问题：分类表来自 galaxy-topics.mjs，样本和标注来自 Codex D7 */
function galaxyCase(definition) {
  const data = galaxyData.topics?.[definition.id];
  if (!data?.samples?.length) return null;
  const known = new Set(data.samples.map((item) => item.id));
  const included = includedSamples(definition).filter((item) => !known.has(item.id));
  for (const item of included) known.add(item.id);
  const samples = [...data.samples, ...included, ...(rankedAdditions[definition.id] ?? []).filter((item) => !known.has(item.id))];
  const excluded = (data.excluded ?? []).filter((item) => !known.has(item.id)).length + (rankedExcluded[definition.id]?.length ?? 0);
  const years = samples.map((item) => item.year);
  const pct = (a, b) => Math.round((100 * a) / b);
  const audit = [
    data.audit?.secondPass && `随机抽 ${data.audit.secondPass} 条隐去首轮结果重读，立场一致 ${pct(data.audit.agree, data.audit.secondPass)}%`,
    definition.checked && `另一个模型再抽 ${definition.checked[1]} 条核对，认同 ${definition.checked[0]} 条`,
  ].filter(Boolean);
  const skipped = excluded ? `玩笑、只有图片或链接、看不出观点的 ${excluded} 条回答没有收录。` : '看不出观点的回答没有收录。';
  return buildCase(
    {
      ...definition,
      answers: [],
      headline: data.headline,
      turningPoints: data.turningPoints ?? [],
      periods: definition.periods ?? autoPeriods(Math.min(...years), Math.max(...years)),
      notes: [...(definition.angle ? [ANGLE_NOTE] : []), ...(definition.notes ?? [])],
    },
    {
      // D7 用 null 表示「没查到」，原题数据是不写这个字段；统一成不写，前端才不会显示「null 赞同」
      samples: samples.filter((item) => !definition.relabel?.[item.id]?.drop).map((item) => ({ ...item, ...definition.relabel?.[item.id] })).map((item) => Object.fromEntries(Object.entries(item).filter(([key, value]) => value !== null || key === 'textLength'))),
      periodTerms: data.periodTerms,
      yearTerms: data.yearTerms,
      gold: fixGold(data.goldPicks ?? [], definition.goldFix),
      // 补标后个别年份会超过 50 条
      yearCap: Math.max(galaxyData.yearCap ?? 50, ...Object.values(Object.groupBy(samples, (row) => row.year)).map((rows) => rows.length)),
      generatedAt: galaxyData.generatedAt,
      labelNotes: [
        '只收录这个知乎原题下的回答，按北京时间分年。没有发布时间的回答，按回答编号在已知时间的回答之间推算年份。',
        `全部样本由 AI 逐条读接口摘要，先写一句话概括，再标立场和理由。${audit.length ? `${audit.join('；')}。` : ''}${skipped}`,
      ],
    },
  );
}

/**
 * 实时生成的话题（server/livegen）：数据结构和 galaxy-topics.json 里的单题相同，但不经过人工修正层。
 * definition.generated = { at, model, collectedAnswers, searchCalls, ... }，页面据此显示「实时生成 · 未经人工复核」。
 */
export function generatedCase(definition, data) {
  const samples = data.samples.map((item) => Object.fromEntries(Object.entries(item).filter(([key, value]) => value !== null || key === 'textLength')));
  const years = samples.map((item) => item.year);
  const audit = data.audit;
  return buildCase(
    { ...definition, answers: [], headline: data.headline, turningPoints: data.turningPoints ?? [], periods: autoPeriods(Math.min(...years), Math.max(...years)), notes: [] },
    {
      samples,
      periodTerms: data.periodTerms,
      yearTerms: data.yearTerms,
      gold: data.goldPicks ?? [],
      yearCap: Math.max(1, ...Object.values(Object.groupBy(samples, (row) => row.year)).map((rows) => rows.length)),
      generatedAt: definition.generated?.at,
      labelNotes: [
        '实时生成：读这道题回答列表里靠前的回答（知乎默认排序），再用搜索补样本少的年份；按北京时间分年。回答列表不给发布时间，由回答编号推算，页面上标「约」；搜索到的回答用接口给出的发布时间和赞同数。',
        `AI 先读一批回答设计分类表，再逐条读接口摘要写一句话概括、标立场和理由；另一轮复核专门检查反话和概括与立场是否一致${audit ? `，复核 ${audit.secondPass} 条，改标或剔除 ${audit.adjudicated} 条` : ''}。没有经过人工检查。`,
      ],
    },
  );
}

const cases = [...casebook.map((definition) => buildCase(definition, originalSources(definition.id))), ...galaxyTopics.map(galaxyCase).filter(Boolean)];
export const timelines = new Map(cases.map(item => [item.summary.id, item.timeline]));
export const topicSummaries = cases.map(item => item.summary);
