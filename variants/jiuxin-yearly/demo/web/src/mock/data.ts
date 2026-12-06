/**
 * 示例数据：全部为虚构，只用来演示界面和状态，不代表任何真实回答或统计。
 * 结构与 src/types.ts 一致，后端可以直接参照。
 */
import type { AnswerRef, Bucket, FreshnessReport, Reason, Stance, Timeline, TopicSummary } from '../types';

const MIN = 10; // 每段少于 10 条记为「样本不足」

type Row = [year: number, counts: number[], summary?: string, reps?: string[]];

function yearBuckets(stances: Stance[], rows: Row[]): Bucket[] {
  return rows.map(([year, c, summary, reps = []]) => {
    const n = c.reduce((a, b) => a + b, 0);
    return {
      key: String(year),
      label: String(year),
      from: year,
      to: year,
      n,
      status: n === 0 ? 'missing' : n < MIN ? 'thin' : 'ok',
      counts: Object.fromEntries(stances.map((s, i) => [s.key, c[i] ?? 0])),
      summary,
      reps,
    };
  });
}

function periodBuckets(years: Bucket[], ranges: [number, number, string, string[]][]): Bucket[] {
  return ranges.map(([from, to, summary, reps]) => {
    const inside = years.filter((b) => b.from >= from && b.to <= to);
    const counts: Record<string, number> = {};
    for (const b of inside) for (const [k, v] of Object.entries(b.counts)) counts[k] = (counts[k] ?? 0) + v;
    const n = inside.reduce((a, b) => a + b.n, 0);
    return {
      key: `${from}-${to}`,
      label: `${from}–${to}`,
      from,
      to,
      n,
      status: n === 0 ? 'missing' : n < MIN ? 'thin' : 'ok',
      counts,
      summary,
      reps,
    };
  });
}

function reasons(list: [key: string, label: string, stance: string, from: number, values: number[]][]): Reason[] {
  return list.map(([key, label, stance, from, values]) => ({
    key,
    label,
    stance,
    countsByYear: Object.fromEntries(values.map((v, i) => [String(from + i), v])),
  }));
}

function answers(list: Omit<AnswerRef, 'url'>[]): Record<string, AnswerRef> {
  return Object.fromEntries(list.map((a) => [a.id, { ...a, url: '' }]));
}

/* ---------------- 话题一：学计算机还有前途吗 ---------------- */

const csStances: Stance[] = [
  { key: 'bull', label: '看好', tone: 'pos' },
  { key: 'bear', label: '看衰', tone: 'neg' },
  { key: 'mixed', label: '看情况', tone: 'neutral' },
];

const csYears = yearBuckets(csStances, [
  [2013, [0, 0, 0]],
  [2014, [4, 1, 1], undefined, ['c01']],
  [2015, [14, 2, 3], '几乎一边倒看好，理由集中在互联网扩张带来的岗位。', ['c02', 'c03']],
  [2016, [20, 3, 5], '看好达到高点，「高起薪」开始和「红利」并列成为主要理由。', ['c04']],
  [2017, [21, 4, 5], '依旧乐观，零星出现「35 岁以后怎么办」的担忧。', ['c05', 'c06']],
  [2018, [19, 6, 5], '乐观为主，但「门槛变高、内卷」第一次进入高频理由。', ['c07']],
  [2019, [11, 12, 7], '看衰首次超过看好，「内卷」成为最常见的理由。', ['c08', 'c09']],
  [2020, [12, 11, 7], '两边几乎持平，讨论重心从「好不好」转向「适合谁」。', ['c10']],
  [2021, [10, 13, 7], '看衰略占上风，裁员相关的亲历开始增多。', ['c11']],
  [2022, [8, 15, 7], '看衰明显占优，「大厂裁员」的提及量翻倍。', ['c12', 'c13']],
  [2023, [7, 16, 7], '「AI 取代」突然成为看衰的第一理由。', ['c14', 'c15']],
  [2024, [6, 15, 9], '悲观延续，但「看情况」的比例开始上升。', ['c16']],
  [2025, [8, 12, 10], '分歧变成主流：越来越多回答强调「看学校、看方向、看个人」。', ['c17', 'c18']],
  [2026, [5, 3, 3], '今年样本尚少，暂不下结论。', ['c19']],
]);

const csPeriods = periodBuckets(csYears, [
  [2013, 2016, '扩张期：几乎一边倒看好，理由是红利和高起薪。', ['c02', 'c04']],
  [2017, 2019, '转折期：内卷和年龄焦虑出现，2019 年看衰首次反超。', ['c06', 'c08']],
  [2020, 2022, '下行期：裁员亲历增多，看衰稳定占优。', ['c11', 'c12']],
  [2023, 2026, 'AI 期：「AI 取代」成为头号理由，同时「看情况」明显增多。', ['c14', 'c17']],
]);

const csTimeline: Timeline = {
  topic: {
    id: 'cs-major',
    title: '学计算机还有前途吗',
    questions: [
      { id: 'q1', title: '现在学计算机专业还有前途吗？', url: '', createdYear: 2014 },
      { id: 'q2', title: '2019 年计算机专业还值得报吗？', url: '', createdYear: 2019 },
      { id: 'q3', title: 'AI 时代还应该学编程吗？', url: '', createdYear: 2023 },
    ],
  },
  stances: csStances,
  buckets: { year: csYears, period: csPeriods },
  reasons: reasons([
    ['dividend', '互联网红利', 'bull', 2014, [3, 10, 14, 13, 10, 5, 3, 2, 1, 0, 0, 0, 0]],
    ['salary', '起薪高', 'bull', 2015, [6, 9, 11, 12, 9, 9, 10, 6, 5, 4, 5, 3]],
    ['newjobs', 'AI 带来新岗位', 'bull', 2023, [3, 4, 6, 3]],
    ['involution', '内卷、门槛变高', 'bear', 2017, [2, 5, 10, 11, 12, 12, 10, 9, 7, 2]],
    ['layoffs', '大厂裁员', 'bear', 2019, [4, 3, 5, 11, 9, 8, 6, 2]],
    ['age', '35 岁危机', 'bear', 2016, [2, 3, 4, 6, 7, 7, 6, 5, 5, 4, 1]],
    ['ai', 'AI 取代', 'bear', 2023, [12, 13, 10, 3]],
    ['depends', '看学校和方向', 'mixed', 2014, [1, 3, 5, 5, 5, 7, 7, 7, 7, 7, 9, 10, 3]],
  ]),
  turningPoints: [
    { year: 2019, title: '看衰的比例首次超过看好', detail: '多条回答提到「投简历的人比岗位多得多」。', evidence: ['c08', 'c09'] },
    { year: 2022, title: '「大厂裁员」的提及量翻倍', detail: '回答里的亲历描述从「听说」变成「我被裁了」。', evidence: ['c12'] },
    { year: 2023, title: '「AI 取代」成为看衰的头号理由', detail: '回答集中提到写代码的 AI 工具开始普及。', evidence: ['c14', 'c15'] },
  ],
  answers: answers([
    { id: 'c01', year: 2014, dateSource: 'estimated', stance: 'bull', voteup: 860, quote: '移动互联网才刚开始，会写代码的人缺口巨大，闭眼报。', authorSelf: '自述：互联网公司工程师', questionTitle: '现在学计算机专业还有前途吗？' },
    { id: 'c02', year: 2015, dateSource: 'created', stance: 'bull', voteup: 5120, quote: '身边同学毕业去了互联网公司，第一年的收入就超过了父母。', authorSelf: '自述：应届毕业生', questionTitle: '现在学计算机专业还有前途吗？' },
    { id: 'c03', year: 2015, dateSource: 'created', stance: 'mixed', voteup: 320, quote: '前途是有的，但前提是你真的喜欢，只为钱来会很痛苦。', questionTitle: '现在学计算机专业还有前途吗？' },
    { id: 'c04', year: 2016, dateSource: 'created', stance: 'bull', voteup: 9800, quote: '这是少数不靠关系、靠本事就能拿高薪的行业。', authorSelf: '自述：工作三年的后端开发', questionTitle: '现在学计算机专业还有前途吗？' },
    { id: 'c05', year: 2017, dateSource: 'created', stance: 'bull', voteup: 2300, quote: '岗位还在增加，学校一般也能找到不错的工作。', questionTitle: '现在学计算机专业还有前途吗？' },
    { id: 'c06', year: 2017, dateSource: 'estimated', stance: 'bear', voteup: 1400, quote: '现在挺好，但没人说得清 35 岁以后的程序员去哪了。', authorSelf: '自述：工作八年的开发', questionTitle: '现在学计算机专业还有前途吗？' },
    { id: 'c07', year: 2018, dateSource: 'created', stance: 'bear', voteup: 3100, quote: '培训班出来的人越来越多，初级岗位的门槛肉眼可见地在涨。', questionTitle: '现在学计算机专业还有前途吗？' },
    { id: 'c08', year: 2019, dateSource: 'created', stance: 'bear', voteup: 7600, quote: '今年校招投了八十多份简历，面试机会不到十个。', authorSelf: '自述：应届硕士', questionTitle: '2019 年计算机专业还值得报吗？' },
    { id: 'c09', year: 2019, dateSource: 'created', stance: 'bear', voteup: 2900, quote: '不是专业不行了，是挤进来的人太多了。', questionTitle: '2019 年计算机专业还值得报吗？' },
    { id: 'c10', year: 2020, dateSource: 'created', stance: 'mixed', voteup: 1800, quote: '与其问计算机有没有前途，不如问你适不适合每天和问题死磕。', questionTitle: '2019 年计算机专业还值得报吗？' },
    { id: 'c11', year: 2021, dateSource: 'estimated', stance: 'bear', voteup: 2600, quote: '组里今年走了三分之一的人，新人基本不招了。', authorSelf: '自述：大厂测试开发', questionTitle: '现在学计算机专业还有前途吗？' },
    { id: 'c12', year: 2022, dateSource: 'created', stance: 'bear', voteup: 11200, quote: '我就是被优化的那一批，三个月还没找到同等薪资的工作。', authorSelf: '自述：前端，工作六年', questionTitle: '现在学计算机专业还有前途吗？' },
    { id: 'c13', year: 2022, dateSource: 'created', stance: 'bull', voteup: 900, quote: '行业降温不等于没前途，好的工程师依然稀缺。', questionTitle: '现在学计算机专业还有前途吗？' },
    { id: 'c14', year: 2023, dateSource: 'created', stance: 'bear', voteup: 15400, quote: '以前一周的活，现在用 AI 工具两天就写完了，那剩下的人去哪？', authorSelf: '自述：独立开发者', questionTitle: 'AI 时代还应该学编程吗？' },
    { id: 'c15', year: 2023, dateSource: 'created', stance: 'bull', voteup: 4200, quote: 'AI 会淘汰只会写增删改查的人，也会放大真正懂系统的人。', questionTitle: 'AI 时代还应该学编程吗？' },
    { id: 'c16', year: 2024, dateSource: 'created', stance: 'mixed', voteup: 2100, quote: '好学校、好方向依然吃香，普通院校的路确实窄了。', questionTitle: 'AI 时代还应该学编程吗？' },
    { id: 'c17', year: 2025, dateSource: 'created', stance: 'mixed', voteup: 3300, quote: '计算机正在从「热门专业」变回「普通专业」，这不一定是坏事。', authorSelf: '自述：高校教师', questionTitle: 'AI 时代还应该学编程吗？' },
    { id: 'c18', year: 2025, dateSource: 'created', stance: 'bull', voteup: 1200, quote: '会用 AI 的程序员反而更值钱了，前提是你懂它在做什么。', questionTitle: 'AI 时代还应该学编程吗？' },
    { id: 'c19', year: 2026, dateSource: 'created', stance: 'bull', voteup: 240, quote: '今年秋招比前两年回暖一些，但只对头部学生。', questionTitle: 'AI 时代还应该学编程吗？' },
  ]),
  sample: {
    total: csYears.reduce((a, b) => a + b.n, 0),
    minPerBucket: MIN,
    dateSource: 'mixed',
    notes: [
      '占比只代表本次抽到的样本，不代表全站或全社会的看法。',
      '每年最多抽 30 条，避免积赞多的老回答占满样本。',
      '2013 年知乎仍是邀请制，用户构成和现在差别很大；当年本话题没有抽到样本。',
      '标「约」的年份由回答编号推算，误差约一年。',
    ],
  },
  generatedAt: '2026-12-01T12:00:00Z',
};

/* ---------------- 话题二：电动车值得买吗 ---------------- */

const evStances: Stance[] = [
  { key: 'yes', label: '值得', tone: 'pos' },
  { key: 'no', label: '不值得', tone: 'neg' },
  { key: 'depends', label: '看情况', tone: 'neutral' },
];

const evYears = yearBuckets(evStances, [
  [2015, [2, 6, 1], undefined, ['e01']],
  [2016, [3, 10, 3], '多数人不看好，续航和充电是绕不开的槛。', ['e02']],
  [2017, [5, 15, 6], '不看好依旧占多数，但「牌照政策」让一部分人开始心动。', []],
  [2018, [7, 15, 8], '保值率差、电池衰减成为新的担忧。', ['e03']],
  [2019, [8, 13, 9], '两边差距缩小，「家里能装充电桩」成了分水岭。', []],
  [2020, [11, 10, 9], '认为值得的比例首次超过不值得。', ['e04']],
  [2021, [15, 7, 8], '用车成本低、智能化体验成为主要理由。', ['e05']],
  [2022, [17, 5, 8], '「续航焦虑」掉出前三大理由。', ['e06']],
  [2023, [19, 4, 7], '值得成为主流，讨论转向「买哪款」。', []],
  [2024, [20, 3, 7], '主流看法稳定，反对意见集中在保值率。', ['e07']],
  [2025, [19, 4, 7], '格局稳定。', []],
  [2026, [8, 1, 3], '今年样本尚少。', []],
]);

const evPeriods = periodBuckets(evYears, [
  [2015, 2018, '观望期：续航和充电是主要顾虑。', ['e02', 'e03']],
  [2019, 2021, '反转期：2020 年认为值得的比例首次反超。', ['e04', 'e05']],
  [2022, 2026, '普及期：讨论从「值不值」转向「买哪款」。', ['e06', 'e07']],
]);

const evTimeline: Timeline = {
  topic: {
    id: 'ev',
    title: '电动车值得买吗',
    questions: [
      { id: 'q4', title: '现在买电动车靠谱吗？', url: '', createdYear: 2015 },
      { id: 'q5', title: '2021 年买新能源车还是燃油车？', url: '', createdYear: 2021 },
    ],
  },
  stances: evStances,
  buckets: { year: evYears, period: evPeriods },
  reasons: reasons([
    ['range', '续航焦虑', 'no', 2015, [5, 8, 11, 10, 8, 6, 4, 2, 1, 1, 1, 0]],
    ['charging', '充电不便', 'no', 2015, [3, 5, 7, 7, 6, 5, 4, 3, 2, 2, 2, 1]],
    ['resale', '保值率差', 'no', 2017, [3, 6, 6, 5, 4, 4, 4, 3, 3, 1]],
    ['cost', '用车成本低', 'yes', 2015, [1, 2, 3, 5, 6, 8, 11, 12, 13, 13, 12, 5]],
    ['plate', '牌照政策', 'yes', 2016, [2, 4, 5, 5, 5, 4, 4, 3, 3, 3, 1]],
    ['smart', '智能化体验', 'yes', 2020, [3, 7, 9, 11, 12, 11, 5]],
    ['home', '看能否装充电桩', 'depends', 2015, [1, 3, 6, 8, 9, 9, 8, 8, 7, 7, 7, 3]],
  ]),
  turningPoints: [
    { year: 2020, title: '认为值得的比例首次超过不值得', evidence: ['e04'] },
    { year: 2022, title: '「续航焦虑」掉出前三大理由', evidence: ['e06'] },
  ],
  answers: answers([
    { id: 'e01', year: 2015, dateSource: 'estimated', stance: 'no', voteup: 640, quote: '冬天续航打对折，长途基本别想。', questionTitle: '现在买电动车靠谱吗？' },
    { id: 'e02', year: 2016, dateSource: 'created', stance: 'no', voteup: 2100, quote: '小区不让装桩，每次充电都要排队一小时。', authorSelf: '自述：车主', questionTitle: '现在买电动车靠谱吗？' },
    { id: 'e03', year: 2018, dateSource: 'created', stance: 'no', voteup: 1500, quote: '开了三年想卖，报价只有新车的三成。', questionTitle: '现在买电动车靠谱吗？' },
    { id: 'e04', year: 2020, dateSource: 'created', stance: 'yes', voteup: 4800, quote: '家里装了桩以后，每公里的成本不到油车的五分之一。', authorSelf: '自述：开了两年的车主', questionTitle: '2021 年买新能源车还是燃油车？' },
    { id: 'e05', year: 2021, dateSource: 'created', stance: 'yes', voteup: 3600, quote: '车机和辅助驾驶的体验，回不去油车了。', questionTitle: '2021 年买新能源车还是燃油车？' },
    { id: 'e06', year: 2022, dateSource: 'created', stance: 'yes', voteup: 2700, quote: '高速服务区基本都有快充了，回老家一路没焦虑过。', questionTitle: '2021 年买新能源车还是燃油车？' },
    { id: 'e07', year: 2024, dateSource: 'created', stance: 'depends', voteup: 1900, quote: '能装桩就买，不能装桩又常跑长途，再等等。', questionTitle: '2021 年买新能源车还是燃油车？' },
  ]),
  sample: {
    total: evYears.reduce((a, b) => a + b.n, 0),
    minPerBucket: MIN,
    dateSource: 'mixed',
    notes: [
      '占比只代表本次抽到的样本，不代表全站或全社会的看法。',
      '每年最多抽 30 条，避免积赞多的老回答占满样本。',
      '标「约」的年份由回答编号推算，误差约一年。',
    ],
  },
  generatedAt: '2026-12-01T12:00:00Z',
};

export const timelines: Record<string, Timeline> = { 'cs-major': csTimeline, ev: evTimeline };

export const summaries: TopicSummary[] = [
  { t: csTimeline, headline: '2019 年看衰首次超过看好，2023 年「AI 取代」成为头号理由' },
  { t: evTimeline, headline: '2020 年认为值得的比例首次反超，2022 年续航焦虑掉出前三' },
].map(({ t, headline }) => ({
  id: t.topic.id,
  title: t.topic.title,
  span: [t.buckets.year[0].from, t.buckets.year[t.buckets.year.length - 1].to] as [number, number],
  total: t.sample.total,
  headline,
  stances: t.stances,
  buckets: t.buckets.year.map(({ key, n, status, counts }) => ({ key, n, status, counts })),
}));

/* ---------------- 旧回答复查示例 ---------------- */

export const freshnessExample: FreshnessReport = {
  answer: {
    id: 'f00',
    url: '',
    year: 2018,
    dateSource: 'created',
    title: '计算机专业毕业后真的好找工作吗？',
    quote: '985 计算机本科，进大厂年薪 30 万很正常。行业还在高速扩张，岗位只会越来越多。就算学校一般，去培训班学半年也能入行。会写代码的人在哪个行业都吃香，35 岁以后转管理就行。',
    voteup: 23400,
    authorSelf: '自述：互联网公司技术负责人',
  },
  stances: csStances,
  premises: [
    { text: '985 计算机本科进大厂，年薪 30 万很正常', verdict: 'changed', explain: '最近两年的回答普遍提到校招名额收缩、薪资分化，30 万更多出现在头部岗位。', evidence: ['f01', 'f02'] },
    { text: '互联网行业还在高速扩张，岗位只会越来越多', verdict: 'changed', explain: '近两年的亲历回答以「缩招」「降本」为主，几乎没有人再描述高速扩张。', evidence: ['f02', 'f03'] },
    { text: '去培训班学半年也能入行', verdict: 'changed', explain: '多条回答提到初级岗位要求明显提高，培训出身的新人求职困难。', evidence: ['f04'] },
    { text: '会写代码的人在哪个行业都吃香', verdict: 'holds', explain: '传统行业数字化的岗位仍在增加，这一点在近两年的回答里依然常见。', evidence: ['f05'] },
    { text: '35 岁以后转管理就行', verdict: 'disputed', explain: '有人认为管理岗位有限、转不过去；也有人认为资深技术岗的出路比以前多。', evidence: ['f06', 'f03'] },
  ],
  answers: answers([
    { id: 'f01', year: 2025, dateSource: 'created', stance: 'bear', voteup: 3200, quote: '今年校招的白菜价比前几年低了一截，30 万只属于少数人。' },
    { id: 'f02', year: 2025, dateSource: 'created', stance: 'bear', voteup: 5100, quote: '我们部门两年没招过应届生了。', authorSelf: '自述：大厂工程师' },
    { id: 'f03', year: 2026, dateSource: 'created', stance: 'mixed', voteup: 800, quote: '不是没有机会，是从「遍地机会」变成了「看你是谁」。' },
    { id: 'f04', year: 2025, dateSource: 'estimated', stance: 'bear', voteup: 1700, quote: '培训班出来投了半年，最后去做了运维外包。' },
    { id: 'f05', year: 2025, dateSource: 'created', stance: 'bull', voteup: 2200, quote: '在制造业做数字化，会写代码的人反而是稀缺资源。', authorSelf: '自述：工厂信息部' },
    { id: 'f06', year: 2026, dateSource: 'created', stance: 'mixed', voteup: 950, quote: '管理岗就那么几个，更现实的路是做到资深专家。' },
  ]),
  recentWindow: { from: 2025, to: 2026, n: 64 },
  checkedAt: '2026-12-01T12:00:00Z',
};
