import { useEffect, useMemo, useRef, useState } from 'react';
import type { Bucket, Stance } from '../types';
import { RiverBody } from './RiverBody';

/**
 * 首页用的缩略长河：只有每年的条数和立场构成（没有每条回答的时间），
 * 把每年的回答放在年中，平滑成一条河；画法与话题页的流光一致。
 */
const ORDER = { pos: 0, neutral: 1, neg: 2 } as const;
const N = 160;
const PAD = 6;

interface Props {
  buckets: Pick<Bucket, 'key' | 'n' | 'counts'>[];
  stances: Stance[];
  height?: number;
}

export function MiniRiver({ buckets, stances, height = 96 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setWidth(e.contentRect.width));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, []);

  const order = useMemo(() => [...stances].sort((p, q) => ORDER[p.tone] - ORDER[q.tone]), [stances]);
  const geo = useMemo(() => {
    const years = buckets.map((b) => Number(b.key));
    const y0 = Math.min(...years);
    const y1 = Math.max(...years) + 1;
    const xs = Array.from({ length: N }, (_, i) => y0 + ((y1 - y0) * i) / (N - 1));
    const sigma = Math.max((y1 - y0) / 22, 0.32);
    const dens = order.map((s) =>
      xs.map((x) =>
        buckets.reduce((sum, b) => {
          const z = (x - (Number(b.key) + 0.5)) / sigma;
          return sum + (b.counts[s.key] ?? 0) * Math.exp(-0.5 * z * z);
        }, 0),
      ),
    );
    const total = xs.map((_, i) => dens.reduce((sum, d) => sum + d[i], 0));
    const max = Math.max(...total, 1e-9);
    const mid = height / 2;
    const halfMax = height / 2 - 6;
    const bands = order.map(() => ({ top: new Array<number>(N), bot: new Array<number>(N) }));
    for (let i = 0; i < N; i++) {
      const half = halfMax * Math.sqrt(total[i] / max);
      let y = mid - half;
      order.forEach((_, k) => {
        const h = total[i] > 0 ? (2 * half * dens[k][i]) / total[i] : 0;
        bands[k].top[i] = y;
        bands[k].bot[i] = y + h;
        y += h;
      });
    }
    const px = xs.map((x) => PAD + ((x - y0) / (y1 - y0)) * (width - PAD * 2));
    const line = (ys: number[]) => px.map((p, i) => `${i ? 'L' : 'M'}${p.toFixed(1)} ${ys[i].toFixed(1)}`).join('');
    const area = (top: number[], bot: number[]) =>
      line(top) + px.map((_, i) => `L${px[N - 1 - i].toFixed(1)} ${bot[N - 1 - i].toFixed(1)}`).join('') + 'Z';
    const ticks = years
      .filter((y, i) => i === 0 || i === years.length - 1 || (years.length <= 8 ? true : y % 5 === 0))
      .map((y) => ({ y, x: PAD + ((y + 0.5 - y0) / (y1 - y0)) * (width - PAD * 2) }))
      // 相邻标签至少隔 40 像素，挤的那个不标（保留首尾优先给首个）
      .filter((t, i, all) => i === 0 || t.x - all[i - 1].x >= 40);
    return { bands, line, area, ticks };
  }, [buckets, order, width, height]);

  return (
    <div className="mini-river" ref={ref} style={{ height: height + 18 }}>
      <svg width={width} height={height + 18} aria-hidden="true">
        <RiverBody skin="flow" bands={geo.bands} tones={order.map((s) => s.tone)} area={geo.area} line={geo.line} />
        {geo.ticks.map((t) => (
          <text key={t.y} x={t.x} y={height + 14} className="mini-river-year">
            {t.y}
          </text>
        ))}
      </svg>
    </div>
  );
}
