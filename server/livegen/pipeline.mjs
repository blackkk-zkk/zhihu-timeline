// 实时生成 · AI 流程：设计分类表 → 逐条标注 → 自动复核 → 写转折点、一句话发现和金句。
// 统计（占比、时代词汇、时代切片）不在这里，交给代码；这里只让模型「读」和「选」，并且逐项校验它的输出。
import { galaxyTopics } from '../data/galaxy-topics.mjs';

const size = (s) => [...(s ?? '')].length;
const clip = (s, n) => [...String(s ?? '').replace(/\s+/gu, ' ').trim()].slice(0, n).join('');

const CONTENT = /[\p{L}\p{N}]/u;
const CLOSERS = new Set([...'。！？!?…”」』）)']);
const OPENERS = new Set([...'“「『（(《']);
/**
 * 在原文里找到模型给的摘句，返回原文中的那一段（保证逐字出自原文）；找不到返回 null。
 * 模型常把中文引号、省略号、空格换成别的写法，或者把两句话拼在一起，所以：
 * 1. 只比「内容字符」（文字和数字），忽略标点和空白，找到后取原文对应的一段；
 * 2. 整句对不上时，取摘句和原文最长的一段公共内容，够长（≥ min 且占摘句六成以上）就用它。
 */
export function locateQuote(text, quote, { min = 12, max = 120 } = {}) {
  const chars = [...String(text ?? '')];
  const at = []; // 第 i 个内容字符在原文里的位置
  const body = [];
  chars.forEach((ch, i) => {
    if (CONTENT.test(ch)) {
      at.push(i);
      body.push(ch.toLowerCase());
    }
  });
  const want = [...String(quote ?? '')].filter((ch) => CONTENT.test(ch)).map((ch) => ch.toLowerCase());
  if (want.length < 6 || !body.length) return null;
  let start = body.join('').indexOf(want.join('')) < 0 ? -1 : indexOfSeq(body, want);
  let length = want.length;
  if (start < 0) {
    // 最长公共连续片段
    let best = 0;
    let end = 0;
    let prev = new Uint16Array(want.length + 1);
    for (let i = 1; i <= body.length; i++) {
      const row = new Uint16Array(want.length + 1);
      for (let j = 1; j <= want.length; j++) {
        if (body[i - 1] === want[j - 1]) {
          row[j] = prev[j - 1] + 1;
          if (row[j] > best) {
            best = row[j];
            end = i;
          }
        }
      }
      prev = row;
    }
    if (best < 10 || best < want.length * 0.6) return null;
    start = end - best;
    length = best;
  }
  let from = at[start];
  let to = at[start + length - 1] + 1;
  while (to < chars.length && CLOSERS.has(chars[to]) && to - from < max) to++; // 带上句末标点
  if (from > 0 && OPENERS.has(chars[from - 1])) from--; // 带上开头的引号、括号
  const out = chars.slice(from, Math.min(to, from + max)).join('').trim();
  return size(out) >= min ? out : null;
}
function indexOfSeq(hay, needle) {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}
const KEY = /^[a-z][a-z0-9-]{1,23}$/u;

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }));
  return out;
}

// ── 1. 设计分类表 ──
const EXAMPLES = ['coder-35', 'no-marriage', 'buy-now'].map((id) => galaxyTopics.find((t) => t.id === id)).filter(Boolean)
  .map((t) => ({ title: t.title, stances: t.stances.map(({ key, label, tone }) => ({ key, label, tone })), reasons: t.reasons.map(({ key, label, stance }) => ({ key, label, stance })), guide: t.guide ?? '' }));

const SCHEMA_SYSTEM = `你是知乎问答的研究助理。任务：读一道知乎问题和一批回答摘要，设计一张「立场分类表」，之后要用它逐条给回答归类，统计不同年份的看法变化。只输出 JSON。`;

function schemaPrompt(title, answers) {
  const samples = answers.map((a) => `[${a.year}] ${clip(a.text, 200)}`).join('\n');
  return `题目：${title}

要求：
1. 恰好 3 种立场，互相排斥，能覆盖绝大多数回答。每种立场：key（英文小写，可含短横线）、label（不超过 8 个汉字，用答主自己会说的话）、tone（三种立场分别是 pos、neg、neutral 各一个：pos 偏肯定或乐观的一方，neg 偏否定或担忧的一方，neutral 看情况、两边都有）。
2. 4 到 7 个理由，每个理由属于一种立场，每种立场 1 到 3 个。理由：key、label（不超过 10 个汉字）、stance（所属立场的 key）。
3. guide：一段不超过 120 字的判断指引，说清边界情况怎么归类，比如「讲自己经历的，看他的结论」。
4. shortTitle：这道题的短名，不超过 8 个汉字。
5. 不要设「其他」类；立场名不要用「支持 / 反对」这种空泛的词，要说出具体看法。

参考（其他题目的分类表）：
${JSON.stringify(EXAMPLES)}

这道题的回答摘要（方括号里是年份）：
${samples}

输出 JSON：{"shortTitle":"","stances":[{"key":"","label":"","tone":""}],"reasons":[{"key":"","label":"","stance":""}],"guide":""}`;
}

export function checkSchema(s) {
  const errors = [];
  if (!Array.isArray(s?.stances) || s.stances.length !== 3) errors.push('立场必须恰好 3 种');
  const tones = new Set((s?.stances ?? []).map((x) => x.tone));
  if (!['pos', 'neg', 'neutral'].every((t) => tones.has(t))) errors.push('三种立场的 tone 必须分别是 pos、neg、neutral');
  const keys = new Set();
  for (const x of s?.stances ?? []) {
    if (!KEY.test(x.key ?? '') || keys.has(x.key)) errors.push(`立场 key 不合规：${x.key}`);
    keys.add(x.key);
    if (!x.label || size(x.label) > 10) errors.push(`立场名为空或超过 10 字：${x.label}`); // 提示词要求 8 字，留 2 字余量
  }
  const rkeys = new Set();
  const per = {};
  for (const r of s?.reasons ?? []) {
    if (!KEY.test(r.key ?? '') || rkeys.has(r.key) || keys.has(r.key)) errors.push(`理由 key 不合规：${r.key}`);
    rkeys.add(r.key);
    if (!keys.has(r.stance)) errors.push(`理由 ${r.key} 的立场不存在`);
    if (!r.label || size(r.label) > 12) errors.push(`理由名为空或超过 12 字：${r.label}`); // 提示词要求 10 字，留 2 字余量
    per[r.stance] = (per[r.stance] ?? 0) + 1;
  }
  const n = s?.reasons?.length ?? 0;
  if (n < 4 || n > 7) errors.push('理由要 4 到 7 个');
  if ([...keys].some((k) => !per[k] || per[k] > 3)) errors.push('每种立场要有 1 到 3 个理由');
  if (!s?.shortTitle || size(s.shortTitle) > 8) errors.push('shortTitle 为空或超过 8 字');
  return errors;
}

export async function designSchema(llm, title, answers) {
  // 每年各取几条，凑 40 条左右当样本
  const byYear = new Map();
  for (const a of answers) byYear.set(a.year, [...(byYear.get(a.year) ?? []), a]);
  const picked = [];
  for (let round = 0; picked.length < 40 && round < 10; round++) for (const list of byYear.values()) if (list[round] && picked.length < 40) picked.push(list[round]);
  let prompt = schemaPrompt(title, picked);
  for (let attempt = 0; attempt < 2; attempt++) {
    const s = await llm.call({ system: SCHEMA_SYSTEM, user: prompt, maxTokens: 1200 });
    const errors = checkSchema(s);
    if (!errors.length) return { shortTitle: s.shortTitle, stances: s.stances, reasons: s.reasons, guide: clip(s.guide, 160) };
    prompt += `\n\n上一次的输出不合规：${errors.join('；')}。请修正后重新输出完整 JSON。`;
  }
  throw new Error('分类表设计两次都不合规');
}

// ── 2. 逐条标注 ──
const LABEL_SYSTEM = `你是知乎问答的研究助理，按给定的分类表逐条给回答归类。规则：
1. 先判断语气：是不是反话、反问、讽刺、玩笑。反话按真实意思标；看不出真实意思的，排除。
2. 下列一律排除（exclude 写原因，至少 4 个字）：玩笑段子打油诗；广告、引流、征婚式自我介绍；小说、编的故事、文学引用；读完看不出立场；只有反问或只有情绪；离题或不在分类表范围内；资讯汇总、新闻转载、疑似不实信息；涉及政治表述、灰色收入、人身攻击、低俗内容。
3. gist：不超过 30 个汉字，用自己的话概括答主的主要观点。写完检查：这句概括能推出你标的 stance，推不出就改标或排除。
4. quote：从原文中逐字摘一句最能看出立场的话，12 到 120 个字，一个字都不能改，不要摘背景介绍。
5. 一条回答只标一个最主要的立场和理由；confidence 取 high / medium / low。
6. 排除要有把握。正文可能是截断的摘要，按已有内容判断：讲自己的经历、举例子、语气委婉的回答，只要能看出答主倾向哪一边，就要标注，把握不大时 confidence 写 low；确实属于第 2 条那几类的才排除。
只输出 JSON。`;

function labelPrompt(def, batch) {
  return `题目：${def.title}
分类表：${JSON.stringify({ stances: def.stances.map(({ key, label }) => ({ key, label })), reasons: def.reasons.map(({ key, label, stance }) => ({ key, label, stance })) })}
判断指引：${def.guide}

回答（id、年份、正文）：
${batch.map((a) => `<${a.id}> [${a.year}] ${clip(a.text, 1200)}`).join('\n\n')}

输出 JSON：{"items":[{"id":"","exclude":null,"stance":"","reason":"","gist":"","quote":"","confidence":""}]}
被排除的条目：exclude 写原因，其余字段留空。每条回答都要有一项。`;
}

export function checkLabel(def, a, item) {
  if (item.exclude) return { exclude: clip(item.exclude, 60).length >= 4 ? clip(item.exclude, 60) : '看不出立场' };
  const stance = def.stances.find((s) => s.key === item.stance);
  const reason = def.reasons.find((r) => r.key === item.reason && r.stance === item.stance);
  if (!stance || !reason) return { exclude: '标签不在分类表内' };
  const gist = clip(item.gist, 30);
  if (size(gist) < 4) return { exclude: '没有写出观点概括' };
  // 摘句必须逐字出自原文：在原文里定位模型给的句子，用原文的那一段（见 locateQuote）
  const quote = locateQuote(a.text, item.quote);
  if (!quote) return { exclude: '摘句在原文里找不到' };
  return {
    sample: {
      id: a.id, year: a.year, createdAt: a.createdAt ?? null, editedAt: a.editedAt ?? null, dateSource: a.dateSource ?? 'created', approxAt: a.createdAt ? null : a.approxAt ?? null,
      rank: a.rank ?? null, voteup: a.voteup ?? null,
      textKind: 'excerpt', textLength: null, sourceKind: 'summary', excerptLength: size(a.text), quote, goldCandidates: [],
      stance: item.stance, reason: item.reason, labelConfidence: ['high', 'medium', 'low'].includes(item.confidence) ? item.confidence : 'medium',
      labelSource: 'summary', gist, gistConfidence: 'medium',
    },
  };
}

/** 年份 → 立场 → 已标注条数：进度页用它把各年份的柱子按立场染色 */
export function stanceByYear(samples) {
  const out = {};
  for (const s of samples) {
    out[s.year] ??= {};
    out[s.year][s.stance] = (out[s.year][s.stance] ?? 0) + 1;
  }
  return out;
}

/**
 * 标一批回答。整批失败（重试后回复仍然解析不了）时拆成两半分别再标，直到只剩一条：
 * 实测里一批十条会因为其中某一条让模型输出坏掉的 JSON 而全部丢掉。
 */
async function labelItems(llm, def, batch) {
  try {
    const items = (await llm.call({ system: LABEL_SYSTEM, user: labelPrompt(def, batch), maxTokens: 2400 })).items;
    if (!Array.isArray(items)) throw new Error('回复里没有 items');
    return items;
  } catch (error) {
    if (error.name === 'BudgetError') throw error;
    if (batch.length <= 1) return [];
    const mid = Math.ceil(batch.length / 2);
    return [...(await labelItems(llm, def, batch.slice(0, mid))), ...(await labelItems(llm, def, batch.slice(mid)))];
  }
}

export async function labelAnswers(llm, def, answers, { batchSize = 10, concurrency = 4, onProgress = () => {} } = {}) {
  const batches = [];
  for (let i = 0; i < answers.length; i += batchSize) batches.push(answers.slice(i, i + batchSize));
  const samples = [];
  const excluded = [];
  let done = 0;
  await pool(batches, concurrency, async (batch) => {
    const items = await labelItems(llm, def, batch);
    const byId = new Map(items.map((x) => [String(x.id), x]));
    for (const a of batch) {
      const r = checkLabel(def, a, byId.get(a.id) ?? { exclude: '模型没有返回这一条' });
      if (r.sample) samples.push(r.sample);
      else excluded.push({ id: a.id, why: r.exclude });
    }
    done += batch.length;
    const latest = samples.filter((s) => batch.some((a) => a.id === s.id)).slice(0, 2);
    onProgress({ stage: 'label', done, total: answers.length, kept: samples.length, excluded: excluded.length, byYear: stanceByYear(samples), latest: latest.map((s) => ({ year: s.year, quote: s.quote, stance: s.stance })) });
  });
  return { samples, excluded };
}

const CODE_REASONS = ['摘句在原文里找不到', '标签不在分类表内', '没有写出观点概括', '模型没有返回这一条'];
/** 排除原因统计：我们自己校验不过的（按原因分）和模型判定排除的（列出最常见的几种说法） */
export function summarizeExcluded(excluded) {
  const byCheck = Object.fromEntries(CODE_REASONS.map((why) => [why, excluded.filter((e) => e.why === why).length]));
  const byModel = excluded.filter((e) => !CODE_REASONS.includes(e.why));
  const counts = new Map();
  for (const e of byModel) counts.set(clip(e.why, 16), (counts.get(clip(e.why, 16)) ?? 0) + 1);
  return { failedOurChecks: byCheck, excludedByModel: byModel.length, modelReasonsTop: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([why, n]) => `${why} ×${n}`) };
}

// ── 3. 自动复核：只看摘句和概括，专门抓反话和「概括推不出立场」 ──
const REVIEW_SYSTEM = `你是严格的复核员。每条给出一个回答的摘句、另一位标注员写的观点概括和所标立场。逐条判断：
1. 摘句是不是反话、玩笑或段子？
2. 观点概括能不能推出所标立场？
结论只能是：ok（没问题）；flip（立场标反了，给出正确的 stance 和 reason）；drop（看不出立场、是玩笑，或者无法判断，写原因）。拿不准就选 drop。只输出 JSON。`;

export async function reviewLabels(llm, def, samples, { batchSize = 25, concurrency = 4, onProgress = () => {} } = {}) {
  const batches = [];
  for (let i = 0; i < samples.length; i += batchSize) batches.push(samples.slice(i, i + batchSize));
  const kept = [];
  const dropped = [];
  let agree = 0;
  let flipped = 0;
  let done = 0;
  const table = JSON.stringify({ stances: def.stances.map(({ key, label }) => ({ key, label })), reasons: def.reasons.map(({ key, label, stance }) => ({ key, label, stance })) });
  await pool(batches, concurrency, async (batch) => {
    let items = [];
    try {
      items = (await llm.call({
        system: REVIEW_SYSTEM,
        user: `题目：${def.title}\n分类表：${table}\n\n${batch.map((s) => `<${s.id}> 摘句：${s.quote}\n概括：${s.gist}\n所标立场：${s.stance}/${s.reason}`).join('\n\n')}\n\n输出 JSON：{"items":[{"id":"","verdict":"ok|flip|drop","stance":"","reason":"","why":""}]}`,
        maxTokens: 2000,
      })).items ?? [];
    } catch (error) {
      if (error.name === 'BudgetError') throw error;
    }
    const byId = new Map(items.map((x) => [String(x.id), x]));
    for (const s of batch) {
      const v = byId.get(s.id);
      if (!v || v.verdict === 'ok') {
        if (v) agree++;
        kept.push(s);
      } else if (v.verdict === 'flip' && def.reasons.some((r) => r.key === v.reason && r.stance === v.stance) && v.stance !== s.stance) {
        flipped++;
        kept.push({ ...s, stance: v.stance, reason: v.reason, labelConfidence: 'low' });
      } else {
        dropped.push({ id: s.id, why: clip(v.why, 60).length >= 4 ? `复核剔除：${clip(v.why, 50)}` : '复核剔除：看不出立场' });
      }
    }
    done += batch.length;
    onProgress({ stage: 'review', done, total: samples.length, agree, flipped, dropped: dropped.length });
  });
  return { samples: kept, dropped, audit: { secondPass: samples.length, agree, adjudicated: flipped + dropped.length } };
}

// ── 4. 转折点、一句话发现、金句：模型只能从给定的回答里选，代码逐项核对 ──
const STORY_SYSTEM = `你是知乎问答的研究助理。根据每一年的统计和代表性回答，写这道题的「一句话发现」「转折点」并挑「金句」。只能依据给出的材料，不要补充材料外的背景。只输出 JSON。`;

export async function writeStory(llm, def, samples, stats, candidates = null) {
  const byYear = new Map();
  for (const s of samples) byYear.set(s.year, [...(byYear.get(s.year) ?? []), s]);
  const label = Object.fromEntries(def.stances.map((s) => [s.key, s.label]));
  const material = [...byYear.keys()].sort().map((y) => {
    // 每年挑 6 条代表：先看赞同数，没有赞同数的按回答列表里的排位（越靠前越好）
    const list = byYear.get(y).sort((a, b) => (b.voteup ?? -1) - (a.voteup ?? -1) || (a.rank ?? 1e9) - (b.rank ?? 1e9)).slice(0, 6);
    const st = stats[y];
    return `${y} 年（${st.n} 条：${Object.entries(st.shares).map(([k, v]) => `${label[k]} ${Math.round(v * 100)}%`).join('，')}）\n${list.map((s) => `  <${s.id}> ${label[s.stance]}｜${s.gist}｜「${s.quote}」`).join('\n')}`;
  }).join('\n');
  const termList = (group) => Object.entries(candidates?.[group] ?? {}).filter(([, l]) => l.length).map(([k, l]) => `  ${k}：${l.map((r) => r.term).join('、')}`).join('\n');
  const terms = candidates ? `\n\n各时期统计上多提的词（候选）：\n${termList('period')}\n各年份统计上多提的词（候选）：\n${termList('year')}` : '';
  const out = await llm.call({
    system: STORY_SYSTEM,
    user: `题目：${def.title}\n\n${material}${terms}\n\n要求：
1. headline：不超过 40 个汉字，用「从……到……」说出看法怎么变了。
2. turningPoints：2 到 4 个，挑立场构成变化明显、或出现新说法的年份。每个：year、title（不超过 14 字）、detail（不超过 60 字）、evidence（2 到 3 个当年的回答 id）。
3. gold：4 到 6 句金句，每句是某条回答摘句里的一段原文（逐字，不超过 60 字），note 写「YYYY 年 · 不超过 12 字的说明」，其中恰好 1 句 featured 为 true，选多数立场里最有代表性的一句。${candidates ? `
4. terms：从上面的候选词里，为每个时期最多挑 5 个、每个年份最多挑 4 个「能代表那段时间」的词，宁缺毋滥：只要具体的名词或说法——新事物、流行语、当时人的处境或选择（如「996」「内卷」「考公」「裁员」「彩礼」）。不要虚词、动词、形容词和哪个年代都会说的泛词（如「进入」「继续」「选择」「以为」「说法」「领域」「简单」），也不要题目里本来就有的词。只能从候选里原样挑，没有合适的就给空数组。` : ''}
输出 JSON：{"headline":"","turningPoints":[{"year":0,"title":"","detail":"","evidence":[""]}],"gold":[{"answerId":"","text":"","note":"","featured":false}]${candidates ? ',"terms":{"period":{"时期":["词"]},"year":{"年份":["词"]}}' : ''}}`,
    maxTokens: 2600,
  });
  const ids = new Map(samples.map((s) => [s.id, s]));
  const turningPoints = (out.turningPoints ?? []).map((p) => ({
    year: Number(p.year), title: clip(p.title, 14), detail: clip(p.detail, 60),
    evidence: [...new Set((p.evidence ?? []).map(String))].filter((id) => ids.get(id)?.year === Number(p.year)).slice(0, 3),
  })).filter((p) => p.title && p.detail && p.evidence.length >= 2);
  const seenYears = new Set();
  const tps = turningPoints.filter((p) => !seenYears.has(p.year) && seenYears.add(p.year)).slice(0, 4);
  const gold = [];
  for (const g of out.gold ?? []) {
    const s = ids.get(String(g.answerId));
    const text = String(g.text ?? '').trim();
    const located = s && text ? locateQuote(s.quote, text, { min: 8, max: 60 }) : null; // 金句也要逐字出自摘句
    if (!located || gold.some((x) => x.answerId === s.id)) continue;
    gold.push({ answerId: s.id, text: located, note: clip(g.note, 50) || `${s.year} 年`, featured: !!g.featured });
  }
  if (gold.length && gold.filter((g) => g.featured).length !== 1) gold.forEach((g, i) => (g.featured = i === 0));
  return { headline: clip(out.headline, 40), turningPoints: tps, goldPicks: gold.slice(0, 6), termPicks: candidates && out.terms && typeof out.terms === 'object' ? out.terms : null };
}
