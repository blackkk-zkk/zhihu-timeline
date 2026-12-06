import { DOMAINS, FEATURED_QUESTIONS } from '../data/galaxy';
import type { PulseRow, Stance, TopicSummary } from '../types';

/**
 * 首页「时代切片」：每一年挑出最有动静的几道题，再算一条跨题的「脉搏」。
 * - 入选：当年有转折点的优先，其次是立场构成变化大的，样本多一点的略占先；同一领域最多 2 道
 * - 脉搏：这一年出现转折点的题数（主）+ 各题立场变化的平均幅度（辅），归一到 0–1
 */
export interface SlicePick {
  summary: TopicSummary;
  row: PulseRow;
  domain: string;
  mainStance: Stance;
  year?: number; // 「代表时刻」里每张卡片各有各的年份；时代切片里都是同一年，不填
}
export interface YearSlice {
  year: number;
  picks: SlicePick[];
  present: number; // 这一年有样本的题数
  turns: number; // 这一年出现转折点的题数
  beat: number; // 0–1，脉搏线的峰高
}

const PICKS = 5;
const PER_DOMAIN = 2;
const domainOf = new Map(DOMAINS.flatMap((d) => d.questions.map((q) => [q.id, d.label] as const)));

export function buildSlices(summaries: TopicSummary[], from: number, to: number): YearSlice[] {
  const raw = [];
  for (let year = from; year <= to; year++) {
    const rows = summaries
      .map((summary) => ({ summary, row: summary.pulse?.find((r) => r.year === year) }))
      .filter((x): x is { summary: TopicSummary; row: PulseRow } => !!x.row);
    const score = ({ row }: { row: PulseRow }) => (row.turning ? 1 : 0) + 2 * (row.shift ?? 0) + 0.1 * Math.min(1, row.n / 40);
    const picks: SlicePick[] = [];
    const perDomain = new Map<string, number>();
    for (const x of [...rows].sort((a, b) => score(b) - score(a))) {
      const domain = domainOf.get(x.summary.questionId ?? '') ?? '';
      if ((perDomain.get(domain) ?? 0) >= PER_DOMAIN) continue;
      perDomain.set(domain, (perDomain.get(domain) ?? 0) + 1);
      const mainStance = x.summary.stances.find((s) => s.key === x.row.main) ?? x.summary.stances[0];
      picks.push({ ...x, domain, mainStance });
      if (picks.length === PICKS) break;
    }
    const turns = rows.filter(({ row }) => row.turning).length;
    const shifts = rows.map(({ row }) => row.shift).filter((v): v is number => v !== undefined);
    const avgShift = shifts.length ? shifts.reduce((a, b) => a + b, 0) / shifts.length : 0;
    raw.push({ year, picks, present: rows.length, turns, avgShift });
  }
  const maxTurns = Math.max(1, ...raw.map((r) => r.turns));
  const maxShift = Math.max(0.01, ...raw.map((r) => r.avgShift));
  return raw.map(({ avgShift, ...r }) => ({ ...r, beat: r.present ? 0.75 * (r.turns / maxTurns) + 0.25 * (avgShift / maxShift) : 0 }));
}

/**
 * 首页默认状态（还没动时间针）展示的「代表时刻」：从用户选定的代表性问题（FEATURED_QUESTIONS）里挑 5 张卡片。
 * 「此刻」这一年样本往往很少，撑不起第一印象，所以默认不放当年的切片。
 * - 每道题取它最有代表性的一年：有金句、有转折点的优先，再看立场变化幅度和当年的回答数；
 * - 5 张里同一领域最多 2 张，年份尽量不重复；最后按年份从早到晚排，读起来像一条时间线。
 */
export function buildFeatured(summaries: TopicSummary[], count = PICKS): SlicePick[] {
  const best = FEATURED_QUESTIONS.flatMap((questionId) => {
    const summary = summaries.find((s) => s.questionId === questionId);
    if (!summary) return [];
    const rows = (summary.pulse ?? [])
      .filter((row) => row.quote && row.n >= 15)
      .map((row) => ({ summary, row, score: (row.turning ? 1 : 0) + 2 * (row.shift ?? 0) + Math.min(1, row.n / 50) }))
      .sort((a, b) => b.score - a.score);
    return rows.slice(0, 3); // 每道题留前三个候选年份，方便避开重复的年份
  }).sort((a, b) => b.score - a.score);
  const picks: SlicePick[] = [];
  const used = { topics: new Set<string>(), years: new Set<number>(), domains: new Map<string, number>() };
  // 第一轮：年份不重复；不够再放宽
  for (const strict of [true, false]) {
    for (const { summary, row } of best) {
      if (picks.length === count) break;
      const domain = domainOf.get(summary.questionId ?? '') ?? '';
      if (used.topics.has(summary.id) || (used.domains.get(domain) ?? 0) >= PER_DOMAIN || (strict && used.years.has(row.year))) continue;
      used.topics.add(summary.id);
      used.years.add(row.year);
      used.domains.set(domain, (used.domains.get(domain) ?? 0) + 1);
      picks.push({ summary, row, domain, mainStance: summary.stances.find((st) => st.key === row.main) ?? summary.stances[0], year: row.year });
    }
  }
  return picks.sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
}
