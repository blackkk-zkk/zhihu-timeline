import type { AnswerRef, Bucket, Stance, Timeline } from '../types';

/**
 * 「细看数据」用到的统计：
 * - 每段回答、按回答数或按赞同票计算的立场占比
 * - 由数据自动算出的几条关键发现（只用样本充足的时间段）
 */
export type Metric = 'count' | 'votes';

export const answersIn = (t: Timeline, b: Pick<Bucket, 'from' | 'to'>) =>
  Object.values(t.answers).filter((a) => a.year >= b.from && a.year <= b.to);

export interface ShareResult {
  share: Record<string, number>;
  count: Record<string, number>;
  votes: Record<string, number>;
  n: number;
  totalVotes: number;
  topVoteShare: number; // 赞同最多的一条占本段全部赞同的比例（衡量「一条回答说了算」的程度）
}

export function stanceShares(list: AnswerRef[], stances: Stance[], metric: Metric): ShareResult | null {
  const count: Record<string, number> = Object.fromEntries(stances.map((s) => [s.key, 0]));
  const votes: Record<string, number> = Object.fromEntries(stances.map((s) => [s.key, 0]));
  let top = 0;
  for (const a of list) {
    if (!a.stance || !(a.stance in count)) continue;
    count[a.stance]++;
    const v = a.voteup ?? 0;
    votes[a.stance] += v;
    top = Math.max(top, v);
  }
  const n = Object.values(count).reduce((x, y) => x + y, 0);
  const totalVotes = Object.values(votes).reduce((x, y) => x + y, 0);
  const base = metric === 'votes' ? votes : count;
  const total = metric === 'votes' ? totalVotes : n;
  if (!total) return null;
  return {
    share: Object.fromEntries(stances.map((s) => [s.key, base[s.key] / total])),
    count,
    votes,
    n,
    totalVotes,
    topVoteShare: totalVotes ? top / totalVotes : 0,
  };
}

/** 关键发现卡片里的小图 */
export type FindingViz =
  | { kind: 'stack'; labels: string[]; cols: Record<string, number>[]; stances: Stance[]; hi: string } // 各段立场构成，hi = 要强调的立场
  | { kind: 'line'; labels: string[]; values: number[]; hi: number[] } // 某个比例随时段的走势，hi = 要强调的点
  | { kind: 'bars'; count: number; votes: number }; // 同一立场：按回答数 vs 按赞同票

export interface Finding {
  key: string;
  big: string; // 大号数字
  unit?: string;
  text: string; // 一句话结论
  tone?: Stance['tone'];
  year?: number; // 点一下跳到哪一年
  viz?: FindingViz;
}

const pct = (x: number) => Math.round(x * 100);

/** 由数据自动算出的关键发现：优先用按时期的切分，只看样本充足（ok）的时间段 */
export function findings(t: Timeline): Finding[] {
  const buckets = (t.buckets.period.length ? t.buckets.period : t.buckets.year).filter((b) => b.status === 'ok');
  if (buckets.length < 2) return [];
  const label = (s: Stance) => `「${s.label}」`;
  const rows = buckets.map((b) => ({ b, r: stanceShares(answersIn(t, b), t.stances, 'count')! }));
  const out: Finding[] = [];

  // 1. 主导立场有没有换人
  const lead = (r: ShareResult) => t.stances.reduce((p, q) => (r.share[q.key] > r.share[p.key] ? q : p));
  const first = rows[0];
  const last = rows[rows.length - 1];
  const l0 = lead(first.r);
  const l1 = lead(last.r);
  if (l0.key !== l1.key) {
    out.push({
      key: 'lead',
      big: `${pct(last.r.share[l1.key])}%`,
      text: `主导看法从${label(l0)}换成了${label(l1)}：${first.b.label} 时前者占 ${pct(first.r.share[l0.key])}%，到 ${last.b.label} 后者占 ${pct(last.r.share[l1.key])}%。`,
      tone: l1.tone,
      year: last.b.from,
      viz: { kind: 'stack', labels: rows.map(({ b }) => b.label), cols: rows.map(({ r }) => r.share), stances: t.stances, hi: l1.key },
    });
  } else {
    const always = rows.every(({ r }) => lead(r).key === l1.key);
    out.push({
      key: 'lead',
      big: `${pct(last.r.share[l1.key])}%`,
      text: `${label(l1)}${always ? '每个时段都是最多的声音' : '在首尾两个时段都是最多的声音'}，在 ${last.b.label} 占 ${pct(last.r.share[l1.key])}%（${first.b.label} 时是 ${pct(first.r.share[l1.key])}%）。`,
      tone: l1.tone,
      year: last.b.from,
      viz: { kind: 'stack', labels: rows.map(({ b }) => b.label), cols: rows.map(({ r }) => r.share), stances: t.stances, hi: l1.key },
    });
  }

  // 2. 变化最大的一次：相邻两段里某个立场涨跌最多
  let swing: { s: Stance; i: number; d: number } | null = null;
  for (let i = 1; i < rows.length; i++) {
    for (const s of t.stances) {
      const d = rows[i].r.share[s.key] - rows[i - 1].r.share[s.key];
      if (!swing || Math.abs(d) > Math.abs(swing.d)) swing = { s, i, d };
    }
  }
  if (swing && Math.abs(swing.d) >= 0.08) {
    const a = rows[swing.i - 1];
    const b = rows[swing.i];
    out.push({
      key: 'swing',
      big: `${swing.d > 0 ? '+' : '−'}${pct(Math.abs(swing.d))}`,
      unit: '个百分点',
      text: `变化最大的一次：${label(swing.s)}从 ${a.b.label} 的 ${pct(a.r.share[swing.s.key])}% ${swing.d > 0 ? '升到' : '降到'} ${b.b.label} 的 ${pct(b.r.share[swing.s.key])}%。`,
      tone: swing.s.tone,
      year: b.b.from,
      viz: { kind: 'line', labels: rows.map(({ b }) => b.label), values: rows.map(({ r }) => r.share[swing!.s.key]), hi: [swing.i - 1, swing.i] },
    });
  }

  // 3. 理由：从第一段到最后一段，被提到的比例涨得最多的那个（或新出现的）
  let rise: { label: string; a: number; b: number; tone: Stance['tone']; fresh: boolean; series: number[] } | null = null;
  for (const reason of t.reasons) {
    const share = (b: Bucket) => {
      let c = 0;
      for (let y = b.from; y <= b.to; y++) c += reason.countsByYear[String(y)] ?? 0;
      return b.n ? c / b.n : 0;
    };
    const a = share(first.b);
    const b = share(last.b);
    const tone = t.stances.find((s) => s.key === reason.stance)?.tone ?? 'neutral';
    if (!rise || b - a > rise.b - rise.a) rise = { label: reason.label, a, b, tone, fresh: a === 0, series: rows.map((x) => share(x.b)) };
  }
  if (rise && rise.b - rise.a >= 0.08) {
    out.push({
      key: 'reason',
      big: `${pct(rise.b)}%`,
      text: rise.fresh
        ? `新出现的理由：${first.b.label} 时没人提「${rise.label}」，到 ${last.b.label} 有 ${pct(rise.b)}% 的回答提到它。`
        : `涨得最多的理由是「${rise.label}」：被提到的比例从 ${pct(rise.a)}% 升到 ${pct(rise.b)}%。`,
      tone: rise.tone,
      year: last.b.from,
      viz: { kind: 'line', labels: rows.map(({ b }) => b.label), values: rise.series, hi: [0, rows.length - 1] },
    });
  }

  // 4. 「写的」和「赞同的」不一样：只在同一时段内比较（早年回答挂得久、攒的赞多，跨时段比会被时间带偏），
  //    跳过被单条高赞回答主导的时段，取按赞同票与按回答数差得最多的那一处
  let best: { s: Stance; b: Bucket; v: number; c: number; leadByCount: boolean } | null = null;
  for (const { b } of rows) {
    const list = answersIn(t, b).filter((a) => typeof a.voteup === 'number');
    const byCount = stanceShares(list, t.stances, 'count');
    const byVotes = stanceShares(list, t.stances, 'votes');
    if (!byCount || !byVotes || byVotes.topVoteShare >= 0.6 || byVotes.totalVotes < 30) continue;
    for (const st of t.stances) {
      const d = byVotes.share[st.key] - byCount.share[st.key];
      if (!best || d > best.v - best.c) {
        best = { s: st, b, v: byVotes.share[st.key], c: byCount.share[st.key], leadByCount: lead(byCount).key === st.key };
      }
    }
  }
  if (best && best.v - best.c >= 0.1) {
    out.push({
      key: 'votes',
      big: `${pct(best.v)}%`,
      text: `${best.b.label} 有赞同数记录的回答里，按赞同票算${label(best.s)}占 ${pct(best.v)}%，按回答数算只有 ${pct(best.c)}%：${
        best.leadByCount ? '本来就是最多的声音，赞同票更向它集中' : '写它的人不算最多，认同它的人更多'
      }。`,
      tone: best.s.tone,
      year: best.b.from,
      viz: { kind: 'bars', count: best.c, votes: best.v },
    });
  }
  return out.slice(0, 4);
}
