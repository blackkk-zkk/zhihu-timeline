/**
 * 前后端数据约定 v2（2026-12-01）
 * 后端接口的返回值必须符合这里的类型。字段改动请同步 docs/数据约定.md。
 *
 * 相对 v1 的变化：
 * - years 改为通用的「时间段」buckets，同时提供按年和按时期两种切分
 * - 每个时间段带 status（正常 / 样本不足 / 缺失）和各立场的条数 counts，占比由前端算
 * - 回答的年份带 dateSource：发布时间（created）或估算（estimated）
 */

/** 立场。tone 决定配色：pos 偏正面，neg 偏负面，neutral 中间 */
export interface Stance {
  key: string;
  label: string;
  tone: 'pos' | 'neg' | 'neutral';
}

/** ok：样本够；thin：有样本但少于 sample.minPerBucket；missing：0 条 */
export type BucketStatus = 'ok' | 'thin' | 'missing';

/** 一个时间段：按年时 from = to */
export interface Bucket {
  key: string; // '2016' 或 '2013-2016'
  label: string; // 显示用：'2016' 或 '2013–2016'
  from: number; // 年份闭区间
  to: number;
  n: number; // 本段样本条数
  estimated?: number; // 本段按编号推算年份的数量
  status: BucketStatus;
  counts: Record<string, number>; // 各立场条数，key 为 Stance.key
  summary?: string; // 一句话概括本段主流看法；样本不足时可省略
  reps: string[]; // 代表性回答 id，按展示顺序
}

export interface Reason {
  key: string;
  label: string;
  stance: string; // 这个理由支撑哪个立场
  countsByYear: Record<string, number>; // 键为年份字符串；按时期显示时前端自己求和
}

export interface TurningPoint {
  year: number;
  title: string; // 例：「看衰的比例首次超过看好」
  detail?: string; // 只能引用回答原文里提到的事件
  evidence: string[]; // 回答 id
}

export interface QuestionRef {
  id: string;
  title: string;
  url: string;
  createdYear?: number;
}

export interface AnswerRef {
  id: string;
  url: string;
  year: number;
  dateSource: 'created' | 'estimated'; // estimated：例如由回答 id 推算
  createdAt?: string;
  approxAt?: string;
  gist?: string; // 一句话观点概括（AI 整理，忠实于回答本身）
  gistConfidence?: 'high' | 'medium' | 'low'; // 用于在时间轴上摆放的大致时间；推算年份的回答由编号插值得到
  editedAt?: string;
  quote: string; // 原文摘句，不整篇转载
  stance?: string;
  reason?: string; // 主要理由（Reason.key）
  voteup?: number;
  sourceKind?: 'summary';
  authorSelf?: string; // 作者自述的身份；不存昵称
  questionTitle?: string;
}

/** 时代金句：逐字摘自某条回答，用来代表那一年的看法 */
export interface GoldQuote {
  year: number;
  answerId: string;
  text: string;
  voteup?: number;
  rankInYear?: number; // 在当年带赞同数的回答里排第几
  note?: string; // 编者说明：为什么选这句
  vivid?: boolean; // 有画面感、只代表答主一部分意思的副句（页面同时显示答主观点）
}

/** 时代词汇（D4）：某个时期明显更常被提到的词 */
export interface EraTerm {
  term: string;
  answers: number; // 该时期提到它的回答条数
  lift: number; // 该时期占比 ÷ 其他时期占比
  gloss?: string; // 不常见的词：一句说明
  evidence: string[]; // 回答 id（quote 里逐字含有这个词）
  evidenceNote?: string;
  evidenceExcerpts?: Record<string, string>; // quote 里没有这个词时，含有它的更长接口摘录（按回答 id）
}

/** 同年的其他回答：已采集、有短摘句，但没标立场 */
export interface OtherAnswer {
  id: string;
  url: string;
  year: number;
  date?: string; // 北京时间 YYYY-MM-DD；没有就只知道年份
  voteup?: number;
  quote: string;
}

/** 实时生成的话题才有：生成时间、搜索次数、采集到的回答数、用到的模型 */
export interface GeneratedInfo {
  at: string;
  listCalls?: number;
  searchCalls: number;
  collectedAnswers: number;
  questionAnswers?: number | null; // 这道题在知乎上的回答总数
  models: Record<string, number>;
}

export interface Timeline {
  generated?: GeneratedInfo;
  topic: { id: string; title: string; questions: QuestionRef[] };
  spotlight?: { summary: string };
  stances: Stance[];
  buckets: { year: Bucket[]; period: Bucket[] }; // period 为空数组时，前端隐藏「按时期」
  reasons: Reason[];
  turningPoints: TurningPoint[];
  goldQuotes?: GoldQuote[];
  terms?: { period: Record<string, EraTerm[]>; year: Record<string, EraTerm[]> };
  answers: Record<string, AnswerRef>;
  others?: OtherAnswer[];
  sample: {
    total: number;
    estimated?: number;
    minPerBucket: number; // 判定 thin 的阈值
    dateSource: 'created' | 'estimated' | 'mixed';
    notes: string[];
  };
  generatedAt: string; // ISO 8601，UTC
}

/** GET /api/topics 的列表项，首页卡片用 */
export interface TopicSummary {
  generated?: GeneratedInfo;
  collected?: number; // 这题已采集的回答数（含没标立场的）
  id: string;
  questionId?: string; // 知乎问题 id，首页银河按它点亮
  tier?: 1 | 2;
  title: string;
  shortTitle?: string;
  span: [number, number];
  total: number;
  headline: string; // 一句话发现，例：「2019 年看衰首次超过看好」
  stances: Stance[];
  buckets: Pick<Bucket, 'key' | 'n' | 'status' | 'counts'>[]; // 按年
  highlight?: { year: number; text: string; voteup?: number }; // 本题赞同最高的一句金句
  pulse?: PulseRow[]; // 首页「时代切片」：每年一行（样本 ≥ 5 条的年份）
}

/** 一道题某一年的切面 */
export interface PulseRow {
  year: number;
  n: number;
  shares: Record<string, number>; // 立场 key → 占比
  main: string; // 占比最高的立场
  shift?: number; // 和前一个有样本的年份比，立场构成变了多少（0–1，样本少时打折）
  delta?: { from: number; points: number }; // 主要立场比前一年多 / 少几个百分点（两年都 ≥ 10 条才给）
  turning?: { title: string; detail: string };
  quote?: { text: string; url?: string; voteup?: number };
  gist?: { text: string; url?: string }; // 没有金句时：当年赞同最高那条回答的观点概括
  term?: string; // 当年（或所在时期）最特有的词
}

export type Verdict = 'holds' | 'changed' | 'disputed' | 'uncertain';

export interface Premise {
  text: string;
  verdict: Verdict;
  explain: string;
  evidence: string[]; // 用于对照的后续回答 id
  sources?: { title: string; url: string }[];
}

/** POST /api/freshness 的返回 */
export interface FreshnessReport {
  answer: AnswerRef & { title: string };
  stances: Stance[]; // 依据摘句上的立场标签用
  premises: Premise[];
  answers: Record<string, AnswerRef>;
  recentWindow: { from: number; to: number; n: number }; // 核对用的回答范围
  checkedAt: string; // ISO 8601，UTC
}

/** GET /api/tasks/{id}：新话题的异步处理进度 */
export interface Task {
  id: string;
  state: 'queued' | 'running' | 'done' | 'failed';
  step: number; // 0 起，指向 steps 里正在进行的一步
  steps: string[];
  topicId?: string; // done 时给出
  error?: string; // failed 时给出，面向用户的一句话
}
