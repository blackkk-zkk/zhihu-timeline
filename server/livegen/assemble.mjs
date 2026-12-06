// 实时生成 · 组装：时代词汇（纯统计）+ 把标注结果拼成和 galaxy-topics.json 单题相同的结构，交给 timeline.mjs 渲染。
import { autoPeriods, mergedPeriods, periodKey } from '../data/galaxy-topics.mjs';
import { fillerWords } from '../data/term-stoplist.mjs';

const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });
const size = (s) => [...s].length;
const GENERIC = new Set([
  // 泛义名词
  '工作', '生活', '城市', '问题', '回答', '感觉', '时间', '公司', '朋友', '个人', '发展', '资源', '作者', '文章', '知乎', '大家', '现在', '自己', '时候', '东西', '事情', '方面', '情况', '时代', '社会', '国家', '中国', '原因', '部分', '内容', '效果', '结果', '答案', '意思', '办法', '方向', '图片', '数量', '水平', '环境', '状态', '关系', '经历', '体验', '别人', '有人', '每个人', '一个人', '国外', '国内', '人类', '世界', '目标', '机会', '能力', '方式', '过程', '程度', '条件', '影响', '作用', '意义', '价值', '原则', '本身', '自身', '其他', '同学', '家人',
  // 代词、连词、副词、量词
  '这个', '那个', '什么', '因为', '所以', '但是', '如果', '可以', '没有', '一个', '我们', '他们', '你们', '已经', '还是', '就是', '真的', '其实', '觉得', '可能', '应该', '需要', '比较', '非常', '一些', '这些', '那些', '很多', '这样', '那样', '然后', '而且', '或者', '以及', '还有', '只是', '不是', '不会', '一定',
  '这么', '那么', '怎么', '如何', '这种', '那种', '一种', '这里', '那里', '下面', '上面', '里面', '当中', '期间', '之前', '之后', '以前', '以后', '以上', '以下', '以外', '左右', '后来', '最近', '最后', '今天', '今年', '去年', '几年', '一年', '一天', '每天', '一次', '一下', '一点', '有点', '有些', '一般', '基本', '主要', '根本', '实际', '实在', '其实是', '甚至', '不仅', '虽然', '然而', '不过', '于是', '除了', '随着', '对于', '而言', '根据', '包括', '比如', '等等', '类似', '相当', '相对', '至少', '仅仅', '只有', '只能', '不能', '不要', '不用', '不够', '不到', '不多', '不少', '不足', '不好', '不错', '并不', '也不', '就不', '我不', '都很', '都能', '都要', '都在', '也有', '我也', '就要', '就得', '就像', '那就', '才能', '能够', '一直', '不断', '总是', '往往', '经常', '永远', '曾经', '同样', '一样', '直接', '简单', '明显', '特别', '极大', '大概', '大约', '多少', '多数', '几个', '所有', '各种', '各自', '更多', '更高', '起来', '出来', '下来', '回来', '回去', '上了', '成了', '变成', '成为', '作为', '属于', '在于', '取决', '来自', '导致', '首先', '一步', '一条', '一名', '一项', '这么多', '如此', '这个词', '肯定', '目前', '当时', '加上', '也没', '也就', '都有', '就有', '我在', '来说', '来讲', '看来', '实际上', '由于', '整个', '其中', '一段', '一起', '半年', '每月', '一个月', '不算', '不大', '不同', '不想', '不敢', '很好', '更好', '突然', '真正', '一定要', '很多人', '人家', '对方', '说明', '带来', '容易', '写到', '继续', '选择', '以为', '不起', '说法', '领域', '提供', '出现', '看到', '任何', '第一', '天天', '当然', '只要', '提前', '现象', '背景', '尝试', '坚持', '建议', '持续', '例子', '资料', '突破', '高级', '一家', '一份', '一线',
  // 泛义动词、形容词
  '认为', '知道', '发现', '喜欢', '希望', '愿意', '相信', '理解', '了解', '认识', '明白', '清楚', '确定', '考虑', '想想', '看看', '我想', '想要', '你要', '你会', '如果你', '如果是', '开始', '进入', '离开', '找到', '得到', '做到', '帮助', '分享', '讨论', '关注', '准备', '保持', '实现', '解决', '负责', '从事', '发生', '表现', '超过', '重要', '正确', '合适', '适合', '优秀', '相关', '具体', '自然', '普通', '新的', '写的', '说的', '过的', '我的', '你的', '自己的',
]);
/** 以「的」「是」开头或结尾的多半是分词碎片（代码的、也是、的话） */
const FRAGMENT = /^[的是了和]|[的是了么吗呢吧着和]$/u;

/** 候选词：分词后 2–6 个汉字的词，并把「程序 + 员」「公务 + 员」这类被切开的碎片拼回去 */
function candidates(text) {
  const out = new Set();
  const segs = [...segmenter.segment(text)].filter((s) => s.isWordLike).map((s) => s.segment);
  segs.forEach((w, i) => {
    if (/^\p{Script=Han}{2,6}$/u.test(w)) out.add(w);
    const next = segs[i + 1];
    if (next && /^\p{Script=Han}{2,3}$/u.test(w) && /^\p{Script=Han}$/u.test(next)) out.add(w + next);
  });
  return out;
}

function excerptAround(text, term) {
  const flat = text.replace(/\s+/gu, ' ');
  const at = flat.indexOf(term);
  const start = Math.max(0, at - 40);
  const end = Math.min(flat.length, at + term.length + 44);
  return (start ? '…' : '') + flat.slice(start, end).trim() + (end < flat.length ? '…' : '');
}

/**
 * 时代词汇：在每个时期（或年份）里，提到某词的回答比例 ÷ 其他时期的比例 ≥ 1.25，且至少 3 条回答提到；
 * 优先选在摘句里就能看到的词，互相包含的词只留一个，每段最多 8 个。证据：2 条回答，摘句里没有的附摘要节选。
 */
export function eraTerms(samples, textOf, title, buckets, limit = 8) {
  const stop = new Set([...fillerWords, ...GENERIC, ...candidates(title)]);
  const words = new Map(samples.map((s) => [s.id, candidates(textOf(s.id) ?? s.quote)]));
  const vocab = new Map();
  for (const [id, set] of words) for (const w of set) if (!stop.has(w) && !FRAGMENT.test(w)) vocab.set(w, [...(vocab.get(w) ?? []), id]);
  const byId = new Map(samples.map((s) => [s.id, s]));
  const out = {};
  for (const [key, from, to] of buckets) {
    const inside = samples.filter((s) => s.year >= from && s.year <= to);
    if (!inside.length) {
      out[key] = [];
      continue;
    }
    const scored = [];
    for (const [term, ids] of vocab) {
      if (ids.length < 3) continue;
      const hit = ids.filter((id) => { const y = byId.get(id).year; return y >= from && y <= to; });
      const outside = ids.length - hit.length;
      if (hit.length < 3 || outside === 0) continue;
      const lift = (hit.length / inside.length) / (outside / (samples.length - inside.length));
      if (lift < 1.25) continue;
      const inQuote = hit.filter((id) => byId.get(id).quote.includes(term));
      scored.push({ term, hit, lift, inQuote });
    }
    scored.sort((a, b) => Number(b.inQuote.length >= 2) - Number(a.inQuote.length >= 2) || b.lift - a.lift || b.hit.length - a.hit.length);
    const chosen = [];
    for (const row of scored) {
      if (chosen.some((x) => x.term.includes(row.term) || row.term.includes(x.term))) continue;
      chosen.push(row);
      if (chosen.length === limit) break;
    }
    out[key] = chosen.map(({ term, hit, lift, inQuote }) => {
      const evidence = [...inQuote, ...hit.filter((id) => !inQuote.includes(id))].slice(0, 2);
      const fromText = evidence.filter((id) => !byId.get(id).quote.includes(term));
      return {
        term, answers: hit.length, lift: Number(lift.toFixed(2)), evidence,
        ...(fromText.length ? { evidenceExcerpts: Object.fromEntries(fromText.map((id) => [id, excerptAround(textOf(id), term)])) } : {}),
      };
    });
  }
  return out;
}

/** 每年的立场构成，给写转折点用 */
export function yearStats(def, samples) {
  const stats = {};
  for (const s of samples) {
    const st = (stats[s.year] ??= { n: 0, counts: {} });
    st.n++;
    st.counts[s.stance] = (st.counts[s.stance] ?? 0) + 1;
  }
  for (const st of Object.values(stats)) st.shares = Object.fromEntries(def.stances.map((x) => [x.key, (st.counts[x.key] ?? 0) / st.n]));
  return stats;
}

/** 分期：按年份自动切段，样本少的年份并到相邻段 */
function periodBuckets(samples) {
  const years = samples.map((s) => s.year);
  return mergedPeriods(years, autoPeriods(Math.min(...years), Math.max(...years))).map((p) => [periodKey(p), p[0], p[1]]);
}
function yearBuckets(samples) {
  const perYear = Object.groupBy(samples, (s) => s.year);
  return Object.keys(perYear).filter((y) => perYear[y].length >= 10).map((y) => [y, Number(y), Number(y)]);
}

/**
 * 时代词汇候选：统计上「这段时间明显多提」的词，每段多给一些，交给写转折点那一步的模型挑出真正代表时代的词
 * （统计挑不掉「进入」「几年」这类泛词）。模型没挑时，组装时退回统计排名前几个。
 */
export function termCandidates(samples, textOf, title) {
  return {
    period: eraTerms(samples, textOf, title, periodBuckets(samples), 16),
    year: eraTerms(samples, textOf, title, yearBuckets(samples), 12),
  };
}

/** 按模型挑的词过滤候选；挑出来的词必须在候选里，按模型给的顺序 */
function pickTerms(cands, picks, limit, fallback) {
  return Object.fromEntries(Object.entries(cands).map(([key, list]) => {
    const want = Array.isArray(picks?.[key]) ? picks[key].map(String) : null;
    if (!want) return [key, list.slice(0, fallback)];
    const byTerm = new Map(list.map((r) => [r.term, r]));
    return [key, [...new Set(want)].map((w) => byTerm.get(w)).filter(Boolean).slice(0, limit)];
  }));
}

/** 拼成 timeline.mjs generatedCase 需要的 definition 和 data */
export function assemble({ questionId, title, schema, samples, excluded, story, audit, textOf, generated, candidates }) {
  const cands = candidates ?? termCandidates(samples, textOf, title);
  const definition = {
    id: `live-${questionId}`, questionId, title, shortTitle: schema.shortTitle,
    stances: schema.stances, reasons: schema.reasons, guide: schema.guide, generated,
  };
  const data = {
    samples, excluded,
    periodTerms: pickTerms(cands.period, story.termPicks?.period, 8, 5),
    yearTerms: pickTerms(cands.year, story.termPicks?.year, 6, 4),
    headline: story.headline, turningPoints: story.turningPoints, goldPicks: story.goldPicks, audit,
  };
  return { definition, data };
}
