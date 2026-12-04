import { DOMAINS } from '../data/galaxy';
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
