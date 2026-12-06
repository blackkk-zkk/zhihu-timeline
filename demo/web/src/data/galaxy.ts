/**
 * 首页「大银河」的问题清单。
 * - 暗星：用户挑出的 25 个问题，提出日期由用户整理
 * - 回答数、浏览量、关注数：Codex 2026-12-03 逐题核对知乎问题页（server/data/galaxy-questions.json 的 metadataSource），
 *   开放平台接口不提供这三项；SAMPLED 是我们已收录的回答样本数，跟全站回答数是两回事
 * - 点亮：已经整理成时间轴的话题（topicId），立场颜色来自 /api/topics 的按年样本
 * - tier：用户标出的重点。1 = 观点整体反转，2 = 观念持续位移
 */
export interface GalaxyQuestion {
  id: string; // 知乎问题 id
  title: string;
  created: string; // 提出日期 YYYY-MM-DD；查不到提问日期的（ChatGPT、逃离北上广）填最早一条收录回答的日期
  answers?: number;
  views?: number;
  followers?: number;
  tier?: 1 | 2;
  topicId?: string;
  answersByYear?: Record<string, number>;
}

export interface GalaxyDomain {
  key: string;
  label: string;
  questions: GalaxyQuestion[];
}

export const GALAXY_START = 2011; // 知乎 2011 年上线

/**
 * 代表性问题（用户选定，按知乎问题 id）：首页银河末端默认只标这几道题的名字，这几缕也画得更亮；
 * 银河下方的「代表时刻」卡片从它们里面挑 5 张。
 */
export const FEATURED_QUESTIONS = [
  '570189639', // ChatGPT
  '22937279', // 程序员 35 岁
  '20267751', // 吃青春饭吗
  '27368268', // 大学四年学什么
  '39997502', // 辛劳一生仍在底层
  '20887105', // 房价为什么高
  '19592298', // 逃离北上广
  '390115434', // 内卷
];
export const TIER_LABEL = { 1: '观点整体反转', 2: '观念持续位移' } as const;

const W = 10000;
const Y = 100000000;

export const DOMAINS: GalaxyDomain[] = [
  {
    key: 'tech',
    label: '科技与程序员',
    questions: [
      { id: '570189639', title: '如何评价 OpenAI 的超级对话模型 ChatGPT？', created: '2022-12-03', answers: 1556, views: 10035322, followers: 10976, topicId: 'chatgpt' },
      { id: '552629698', title: '都说计算机今年炸了，究竟炸到什么程度呢？', created: '2022-09-09', answers: 1434, views: 41675320, followers: 10962, tier: 1 },
      { id: '22937279', title: '程序员工作只能做到 35 岁吗？之后的路是怎么走的呢？', created: '2014-03-05', answers: 352, views: 2443014, followers: 5418, tier: 1 },
      { id: '39813913', title: '程序员到底有多累、多辛苦？', created: '2016-01-25', answers: 1080, views: 5562062, followers: 14070 },
      { id: '41328565', title: '上了年纪的大多数程序员都转行了吗？', created: '2016-03-13', answers: 198, views: 1228777, followers: 4129 },
      { id: '20448124', title: '为什么中国的程序员总被称为「码农」？', created: '2012-08-28', answers: 128, views: 704564, followers: 1647 },
      { id: '20267751', title: '国内的程序员（软件工程师）这一职业，是吃青春饭的吗？', created: '2012-05-30', answers: 112, views: 953521, followers: 2097 },
    ],
  },
  {
    key: 'edu',
    label: '教育与读书',
    questions: [
      { id: '266720591', title: '自学计算机该先从什么开始？入门推荐学什么语言？', created: '2018-02-05', answers: 333, views: 1394147, followers: 1738 },
      { id: '27368268', title: '计算机专业大学生应该在大学四年踏实学哪些东西？', created: '2015-01-02', answers: 277, views: 2879372, followers: 12439 },
      { id: '29815293', title: '复读生是否对应届生不公平，是否该对复读生采取限制措施？', created: '2015-04-23', answers: 3339, views: 5681046, followers: 5012 },
      { id: '31645327', title: '读博士有多苦？', created: '2015-06-26', answers: 479, views: 4326579, followers: 8237 },
    ],
  },
  {
    key: 'city',
    label: '城市与房子',
    questions: [
      { id: '19592298', title: '现在的人真的会逃离「北上广」转投二三线城市工作吗？他们现在过得怎么样？', created: '2011-04-26', answers: 601, views: 3290795, followers: 9379, topicId: 'leaving-megacities' },
      { id: '20887105', title: '中国的房价为什么这么高？', created: '2013-03-26', answers: 630, views: 3392921, followers: 6298, tier: 1 },
      { id: '650822684', title: '房价一直在降，现在该不该买房？', created: '2024-03-30', answers: 3066, views: 19070495, followers: 6677, tier: 2 },
      { id: '22614212', title: '为什么很多年轻人都愿意到京沪穗深打拼？', created: '2014-01-27', answers: 5041, views: 18824608, followers: 104903 },
    ],
  },
  {
    key: 'work',
    label: '工作与阶层',
    questions: [
      { id: '390115434', title: '怎样通俗易懂地解释内卷是什么意思？', created: '2020-04-23', answers: 2192, views: 13038680, followers: 13062, topicId: 'involution' },
      { id: '50587609', title: '国内为什么开始盛行 996 工作制？', created: '2016-09-12', answers: 117, views: 454563, followers: 337 },
      { id: '21104354', title: '体制内 3000，体制外 15000，你怎么选？', created: '2013-05-24', answers: 1545, views: 10260851, followers: 7995 },
      { id: '39997502', title: '为什么很多人辛劳一生，仍然生活在社会底层？', created: '2016-01-30', answers: 9732, views: 26604828, followers: 100920 },
      { id: '24114362', title: '年收入一万元上下的人都是怎么过日子的？', created: '2014-06-11', answers: 269, views: 461591, followers: 4706 },
      { id: '309174181', title: '家里很穷是一种怎样的体验？', created: '2019-01-15', answers: 150, views: 597436, followers: 329 },
      { id: '21809313', title: '年收入 100 万在目前中国属于什么水平？', created: '2013-10-14', answers: 1112, views: 9329489, followers: 19344 },
    ],
  },
  {
    key: 'family',
    label: '婚恋与家庭',
    questions: [
      { id: '318826444', title: '为什么现在越来越多的年轻人不想结婚？', created: '2019-04-04', answers: 939, views: 5908951, followers: 2421, tier: 2 },
      { id: '53584697', title: '该不该问男方要 100 万彩礼？', created: '2016-12-13', answers: 2300, views: 7145371, followers: 7531, tier: 1 },
      { id: '20799658', title: '为什么有「剩女问题」？为什么许多优秀的中国女性，还找不到对象？', created: '2013-02-24', answers: 1810, views: 6619057, followers: 18904 },
    ],
  },
  {
    key: 'era',
    label: '时代与记忆',
    questions: [
      { id: '28247984', title: '你是什么时候感觉到「中国强大了」？', created: '2015-02-18', answers: 12542, views: 334123099, followers: 89798 },
    ],
  },
];

/**
 * Codex D5/D6（2026-12-03 网页补查后）：每题已收录的回答样本数和样本覆盖的年份。
 * 这是样本，不是全站回答数：银河的粗细按上面的回答数（知乎问题页），这里只用来标出「已收录多少」。
 */
export const SAMPLED: Record<string, { n: number; from: number; to: number }> = {
  '552629698': { n: 254, from: 2022, to: 2026 },
  '22937279': { n: 299, from: 2014, to: 2026 },
  '39813913': { n: 197, from: 2016, to: 2026 },
  '41328565': { n: 197, from: 2016, to: 2026 },
  '20448124': { n: 128, from: 2012, to: 2026 },
  '20267751': { n: 100, from: 2012, to: 2023 },
  '266720591': { n: 100, from: 2018, to: 2026 },
  '27368268': { n: 180, from: 2015, to: 2026 },
  '29815293': { n: 104, from: 2015, to: 2025 },
  '31645327': { n: 99, from: 2015, to: 2025 },
  '20887105': { n: 255, from: 2013, to: 2026 },
  '650822684': { n: 256, from: 2024, to: 2026 },
  '22614212': { n: 104, from: 2014, to: 2024 },
  '50587609': { n: 51, from: 2016, to: 2025 },
  '21104354': { n: 203, from: 2013, to: 2025 },
  '39997502': { n: 204, from: 2016, to: 2026 },
  '24114362': { n: 100, from: 2014, to: 2022 },
  '309174181': { n: 100, from: 2019, to: 2026 },
  '21809313': { n: 202, from: 2015, to: 2026 },
  '318826444': { n: 205, from: 2019, to: 2026 },
  '53584697': { n: 205, from: 2016, to: 2026 },
  '20799658': { n: 200, from: 2013, to: 2025 },
  '28247984': { n: 114, from: 2016, to: 2026 },
  '570189639': { n: 228, from: 2022, to: 2026 },
  '19592298': { n: 218, from: 2011, to: 2026 },
  '390115434': { n: 241, from: 2020, to: 2026 },
};

/** 按 /api/topics 点亮：哪道题已经整理成时间线，就给它填上 topicId */
export function litDomains(summaries: { id: string; questionId?: string }[] = []): GalaxyDomain[] {
  const byQuestion = new Map(summaries.filter((s) => s.questionId).map((s) => [s.questionId!, s.id]));
  return DOMAINS.map((d) => ({ ...d, questions: d.questions.map((q) => ({ ...q, topicId: byQuestion.get(q.id) ?? q.topicId })) }));
}

export const zhihuQuestionUrl = (id: string) => `https://www.zhihu.com/question/${id}`;

/** 1.34 亿 / 4168 万 / 5418 */
export function bigNumber(n?: number) {
  if (n === undefined) return '—';
  if (n >= Y) return `${(n / Y).toFixed(2).replace(/\.?0+$/, '')} 亿`;
  if (n >= W) return `${(n / W).toFixed(n >= 100 * W ? 0 : 1).replace(/\.0$/, '')} 万`;
  return String(Math.round(n));
}

/** 日期 → 小数年份（2016-07-01 ≈ 2016.5） */
export function yearOf(date: string) {
  const [y, m = '1', d = '1'] = date.split('-');
  return Number(y) + (Number(m) - 1) / 12 + (Number(d) - 1) / 365;
}
