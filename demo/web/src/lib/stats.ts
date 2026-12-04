import type { AnswerRef, Bucket, Reason, Stance, TurningPoint } from '../types';

/** 各立场在本段样本里的占比（0–1）；缺失段返回 null */
export function shares(b: Pick<Bucket, 'n' | 'counts'>, stances: Stance[]): Record<string, number> | null {
  if (b.n === 0) return null;
  return Object.fromEntries(stances.map((s) => [s.key, (b.counts[s.key] ?? 0) / b.n]));
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;

/** 理由在每个时间段里被提到的次数（按时期时把年份加起来） */
export function reasonSeries(r: Reason, buckets: Bucket[]): number[] {
  return buckets.map((b) => {
    let sum = 0;
    for (let y = b.from; y <= b.to; y++) sum += r.countsByYear[String(y)] ?? 0;
    return sum;
  });
}

/** 转折点落在哪个时间段 */
export function bucketOfYear(buckets: Bucket[], year: number): Bucket | undefined {
  return buckets.find((b) => year >= b.from && year <= b.to);
}

export function turningPointsIn(points: TurningPoint[], b: Bucket): TurningPoint[] {
  return points.filter((p) => p.year >= b.from && p.year <= b.to);
}

/** 估算年份前面加「约」 */
export const yearText = (a: Pick<AnswerRef, 'year' | 'dateSource'>) =>
  a.dateSource === 'estimated' ? `约 ${a.year}` : String(a.year);

export const voteText = (n?: number) =>
  n === undefined ? '' : n >= 10000 ? `${(n / 10000).toFixed(1)} 万赞同` : `${n} 赞同`;

export const thisYear = () => new Date().getUTCFullYear();

/** 默认选中的时间段：第一个转折点所在段，没有就选最后一个样本充足的段 */
export function defaultBucket(buckets: Bucket[], points: TurningPoint[]): Bucket {
  const tp = points[0] && bucketOfYear(buckets, points[0].year);
  return tp ?? [...buckets].reverse().find((b) => b.status === 'ok') ?? buckets[buckets.length - 1];
}
