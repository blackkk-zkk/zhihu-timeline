import { useEffect, useMemo, useRef, useState } from 'react';
import type { Bucket, Stance, Timeline } from '../types';
import { answersIn, stanceShares, type FindingViz as FindingVizData } from '../lib/analysis';
import { PAPER } from '../lib/palette';

/**
 * 「编年册」里的图（浅色纸面，配色与上半页长河的「流光」同一色系）：
 * （时代词汇长卷在 TermsScroll.tsx）
 * - StanceAlluvial 立场：粗柱 = 按回答数，旁边细柱 = 按赞同票；相邻粗柱之间用同色带子相连；
 *   立场名直接写在最后一根柱子右侧；样本少的时段用斜线排线；转折点在图上直接标注
 * - ReasonStreams 理由：每个理由一条「小溪」，粗细 = 在该时段被提到的比例，涨落一眼可见
 * 点列标签：上面的长河切过去；点色块 / 小溪：打开证据抽屉
 */
type Tone = Stance['tone'];
const ORDER = { pos: 0, neutral: 1, neg: 2 } as const;
const GOLD = '#b8861b';

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setWidth(e.contentRect.width));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** 共用的渐变和排线：柱子上亮下深（v），小溪两边亮中间深（s），样本少用斜线排线（不用点状网纹） */
export function PaperDefs({ id }: { id: string }) {
  return (
    <defs>
      {(Object.keys(PAPER) as Tone[]).map((t) => (
        <g key={t}>
          <linearGradient id={`${id}-${t}-v`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={PAPER[t][1]} />
            <stop offset="1" stopColor={PAPER[t][0]} />
          </linearGradient>
          <linearGradient id={`${id}-${t}-s`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={PAPER[t][1]} />
            <stop offset="0.5" stopColor={PAPER[t][0]} />
            <stop offset="1" stopColor={PAPER[t][1]} />
          </linearGradient>
        </g>
      ))}
      <pattern id={`${id}-hatch`} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(-35)">
        <line x1="0" y1="0" x2="0" y2="6" stroke="#fffdf9" strokeWidth="2.2" strokeOpacity="0.75" />
      </pattern>
    </defs>
  );
}

interface ChartProps {
  t: Timeline;
  buckets: Bucket[];
  selected: number;
  onPick: (i: number) => void;
}

/* ------------------------------ 立场 ------------------------------ */

export function StanceAlluvial({ t, buckets, selected, onPick, onSegment }: ChartProps & { onSegment: (i: number, stance: string) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const stances = useMemo(() => [...t.stances].sort((p, q) => ORDER[p.tone] - ORDER[q.tone]), [t]);
  const H = 360;
  const top = 52;
  const bot = H - 62;
  const labelW = Math.min(150, width * 0.16);
  const n = buckets.length;
  const colW = Math.max(24, Math.min(58, ((width - labelW) * 0.42) / n));
  const vW = Math.max(6, Math.round(colW * 0.22));
  const groupW = colW + 4 + vW;
  const left = 6;
  const right = width - labelW - 10;
  const x = (i: number) => (n === 1 ? (right - groupW) / 2 : left + (i * (right - left - groupW)) / (n - 1));
  const span = n > 1 ? (right - left - groupW) / (n - 1) : right;

  const count = useMemo(() => buckets.map((b) => stanceShares(answersIn(t, b), t.stances, 'count')), [t, buckets]);
  const votes = useMemo(
    () =>
      buckets.map((b) => {
        const all = answersIn(t, b);
        const known = all.filter((a) => typeof a.voteup === 'number');
        // 有赞同数的回答太少（不到 5 条或不到三成）时不画细柱：几条回答撑不起「按赞同票」的比例
        return known.length >= Math.max(5, all.length * 0.3) ? stanceShares(known, t.stances, 'votes') : null;
      }),
    [t, buckets],
  );
  const stack = (r: ReturnType<typeof stanceShares>) => {
    if (!r) return null;
    let y = top;
    return stances.map((st) => {
      const h = r.share[st.key] * (bot - top);
      const seg = { y0: y, y1: y + h, share: r.share[st.key] };
      y += h;
      return seg;
    });
  };
  const cols = count.map(stack);
  const vcols = votes.map(stack);
  const tps = buckets.map((b) => t.turningPoints.filter((p) => p.year >= b.from && p.year <= b.to));
  const lastIdx = cols.map((c, i) => (c ? i : -1)).filter((i) => i >= 0).pop() ?? -1;

  // 立场名直接标在最后一根柱子右侧，上下至少隔 30 像素
  const endLabels = useMemo(() => {
    if (lastIdx < 0) return [];
    const c = cols[lastIdx]!;
    const out = stances.map((st, k) => ({ st, k, y: (c[k].y0 + c[k].y1) / 2, share: c[k].share }));
    for (let i = 1; i < out.length; i++) if (out[i].y - out[i - 1].y < 30) out[i].y = out[i - 1].y + 30;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastIdx, count, stances]);

  return (
    <div className="dc" ref={ref}>
      <svg width={width} height={H} role="img" aria-label={`${t.topic.title}：每个时间段各立场的占比，粗柱按回答数、细柱按赞同票`}>
        <PaperDefs id="al" />
        {/* 连接带：同一立场在相邻两根粗柱之间 */}
        {cols.map((c, i) => {
          const next = cols[i + 1];
          if (!c || !next) return null;
          const x0 = x(i) + groupW + 2;
          const x1 = x(i + 1);
          const mx = (x0 + x1) / 2;
          return stances.map((st, k) => (
            <path
              key={`${i}-${st.key}`}
              d={`M${x0} ${c[k].y0} C${mx} ${c[k].y0} ${mx} ${next[k].y0} ${x1} ${next[k].y0} L${x1} ${next[k].y1} C${mx} ${next[k].y1} ${mx} ${c[k].y1} ${x0} ${c[k].y1} Z`}
              fill={PAPER[st.tone][1]}
              className="dc-link"
            />
          ));
        })}

        {buckets.map((b, i) => {
          const c = cols[i];
          const v = vcols[i];
          const on = i === selected;
          const thin = b.status === 'thin';
          const dominated = votes[i] && votes[i]!.topVoteShare >= 0.6;
          return (
            <g key={b.key} className="dc-col" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect x={x(i) - 8} y={top - 10} width={groupW + 16} height={bot - top + 70} className={`dc-hit${on ? ' on' : ''}`} onClick={() => onPick(i)} />
              {c ? (
                c.map((seg, k) => {
                  const h = Math.max(0, seg.y1 - seg.y0 - 2);
                  return (
                    <g
                      key={stances[k].key}
                      className="dc-seg"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSegment(i, stances[k].key);
                      }}
                    >
                      <rect x={x(i)} y={seg.y0 + 1} width={colW} height={h} rx={3} fill={`url(#al-${stances[k].tone}-v)`} />
                      {thin && h > 0 && <rect x={x(i)} y={seg.y0 + 1} width={colW} height={h} rx={3} fill="url(#al-hatch)" pointerEvents="none" />}
                      {h > 20 && colW >= 30 && (
                        <text x={x(i) + colW / 2} y={(seg.y0 + seg.y1) / 2 + 4} className={`dc-pct ${stances[k].tone}`}>
                          {Math.round(seg.share * 100)}
                        </text>
                      )}
                    </g>
                  );
                })
              ) : (
                <rect x={x(i)} y={top} width={colW} height={bot - top} rx={3} className="dc-missing" onClick={() => onPick(i)} />
              )}
              {/* 细柱：按赞同票 */}
              {v &&
                v.map((seg, k) => {
                  const h = Math.max(0, seg.y1 - seg.y0 - 2);
                  return h > 0 ? (
                    <g key={`v${k}`} opacity={dominated ? 0.55 : 0.95}>
                      <rect x={x(i) + colW + 4} y={seg.y0 + 1} width={vW} height={h} rx={2} fill={`url(#al-${stances[k].tone}-v)`} />
                      {dominated && <rect x={x(i) + colW + 4} y={seg.y0 + 1} width={vW} height={h} rx={2} fill="url(#al-hatch)" />}
                    </g>
                  ) : null;
                })}
              {on && <rect x={x(i) - 4} y={top - 3} width={groupW + 8} height={bot - top + 6} rx={5} className="dc-on" style={{ stroke: GOLD }} />}
              {/* 转折点：直接写在图上，放不下就只留菱形 */}
              {tps[i].length > 0 && (
                <g className="dc-tp">
                  <path d={`M${x(i) + colW / 2} ${top - 20} l5 5 l-5 5 l-5 -5z`} />
                  {span >= 110 && (
                    <text
                      x={i === 0 && n > 1 ? x(i) : i === n - 1 && n > 1 ? x(i) + groupW : x(i) + colW / 2}
                      y={top - 28}
                      className="dc-tp-text"
                      style={{ textAnchor: i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle' }}
                    >
                      {tps[i][0].title.length > Math.floor(span / 13) ? `${tps[i][0].title.slice(0, Math.floor(span / 13) - 1)}…` : tps[i][0].title}
                    </text>
                  )}
                  <title>{tps[i].map((p) => `${p.year}：${p.title}`).join('\n')}</title>
                </g>
              )}
              <text x={x(i) + groupW / 2} y={bot + 22} className={`dc-label${on ? ' on' : ''}`} onClick={() => onPick(i)}>
                {b.label}
              </text>
              <text x={x(i) + groupW / 2} y={bot + 38} className={`dc-n${thin ? ' thin' : ''}`}>
                {b.n ? `${b.n} 条` : '未收录'}
              </text>
              {dominated && (
                <text x={x(i) + groupW / 2} y={bot + 53} className="dc-n thin">
                  细柱：一条占 {Math.round(votes[i]!.topVoteShare * 100)}%
                </text>
              )}
            </g>
          );
        })}

        {/* 立场名直接标在右侧 */}
        {endLabels.map(({ st, y, share }) => (
          <g key={st.key}>
            <line x1={x(lastIdx) + groupW + 4} x2={x(lastIdx) + groupW + 12} y1={y} y2={y} stroke={PAPER[st.tone][0]} strokeWidth={1.2} />
            <text x={x(lastIdx) + groupW + 16} y={y + 4} className="dc-endlabel" style={{ fill: PAPER[st.tone][0] }}>
              {st.label} {Math.round(share * 100)}%
            </text>
          </g>
        ))}
      </svg>

      {hover !== null && count[hover] && (
        <div className="dc-tip" style={{ left: Math.min(Math.max(x(hover) + groupW / 2 - 125, 0), width - 250), top: top - 6 }}>
          <b>{buckets[hover].label}</b>
          <span className="muted">
            {count[hover]!.n} 条回答{votes[hover] ? ` · ${votes[hover]!.totalVotes.toLocaleString('zh-CN')} 个赞同` : ''}{buckets[hover].status === 'thin' ? ' · 样本少，仅供参考' : ''}
          </span>
          {stances.map((st) => (
            <span key={st.key} className="dc-tip-row">
              <i style={{ background: PAPER[st.tone][0] }} />
              {st.label}
              <em>
                {Math.round(count[hover]!.share[st.key] * 100)}%
                {votes[hover] ? ` / 赞同 ${Math.round(votes[hover]!.share[st.key] * 100)}%` : ''}
              </em>
            </span>
          ))}
          {votes[hover] && votes[hover]!.topVoteShare >= 0.6 && (
            <span className="muted">赞同最多的一条回答占本段 {Math.round(votes[hover]!.topVoteShare * 100)}%，细柱几乎由它决定</span>
          )}
          <span className="muted">点色块：看是哪些回答</span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ 理由 ------------------------------ */

/** 过一组点画平滑曲线（Catmull-Rom 转三次贝塞尔） */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

export function ReasonStreams({ t, buckets, selected, onPick, onCell }: ChartProps & { onCell: (i: number, reason: string) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const rows = useMemo(() => {
    const tone = (key: string) => t.stances.find((s) => s.key === key)?.tone ?? 'neutral';
    return t.reasons
      .map((r) => {
        const counts = buckets.map((b) => {
          let c = 0;
          for (let y = b.from; y <= b.to; y++) c += r.countsByYear[String(y)] ?? 0;
          return c;
        });
        const shares = counts.map((c, i) => (buckets[i].n ? c / buckets[i].n : 0));
        return { r, tone: tone(r.stance), counts, shares, total: counts.reduce((a, b) => a + b, 0) };
      })
      .sort((p, q) => ORDER[p.tone] - ORDER[q.tone] || q.total - p.total);
  }, [t, buckets]);
  const labelW = Math.min(190, width * 0.24);
  const rightW = 96;
  const rowH = 50;
  const headH = 30;
  const n = buckets.length;
  const x0 = labelW + 14;
  const x1 = width - rightW - 14;
  const cx = (i: number) => (n === 1 ? (x0 + x1) / 2 : x0 + (i * (x1 - x0)) / (n - 1));
  const maxShare = Math.max(0.01, ...rows.flatMap((row) => row.shares));
  const H = headH + rows.length * rowH + 6;
  const covered = buckets.map((b) => b.n > 0);

  const trend = (shares: number[]) => {
    const idx = shares.map((_, i) => i).filter((i) => covered[i]);
    if (idx.length < 2) return { text: '—', cls: '' };
    const a = shares[idx[0]];
    const b = shares[idx[idx.length - 1]];
    if (a === 0 && b > 0) return { text: '新出现', cls: 'up' };
    if (b === 0 && a > 0) return { text: '淡出', cls: 'down' };
    const d = Math.round((b - a) * 100);
    if (d >= 5) return { text: `↗ +${d}`, cls: 'up' };
    if (d <= -5) return { text: `↘ ${d}`, cls: 'down' };
    return { text: '→ 持平', cls: '' };
  };

  return (
    <div className="dc" ref={ref}>
      <svg width={width} height={H} role="img" aria-label={`${t.topic.title}：各理由在每个时间段被提到的比例`}>
        <PaperDefs id="rs" />
        {selected >= 0 && <rect x={cx(selected) - 26} y={0} width={52} height={H} rx={6} className="dc-col-on" />}
        {buckets.map((b, i) => (
          <g key={b.key}>
            <line x1={cx(i)} x2={cx(i)} y1={headH - 6} y2={H} className="dc-rule" />
            <text x={cx(i)} y={18} className={`dc-label${i === selected ? ' on' : ''}`} onClick={() => onPick(i)}>
              {b.label}
            </text>
          </g>
        ))}
        <text x={width - rightW / 2} y={18} className="dc-label">
          首尾变化
        </text>
        {rows.map((row, k) => {
          const y = headH + k * rowH + rowH / 2;
          const half = rowH / 2 - 6;
          const top = row.shares.map((s, i) => [cx(i), y - Math.max(0.6, half * (s / maxShare))] as [number, number]);
          const bottom = row.shares.map((s, i) => [cx(i), y + Math.max(0.6, half * (s / maxShare))] as [number, number]).reverse();
          // 只有一个时间段时画不出曲线（两个点才成线）：画成一小段等宽的条
          const d =
            top.length < 2
              ? `M${top[0][0] - 26} ${top[0][1]} L${top[0][0] + 26} ${top[0][1]} L${top[0][0] + 26} ${bottom[0][1]} L${top[0][0] - 26} ${bottom[0][1]} Z`
              : `${smooth(top)} L${bottom[0][0]} ${bottom[0][1]} ${smooth(bottom).slice(1)} Z`;
          const tr = trend(row.shares);
          return (
            <g
              key={row.r.key}
              className="rs-row"
              onClick={(e) => {
                const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                const px = e.clientX - box.left;
                let best = 0;
                for (let i = 1; i < n; i++) if (Math.abs(cx(i) - px) < Math.abs(cx(best) - px)) best = i;
                onCell(best, row.r.key);
              }}
            >
              <rect x={0} y={y - rowH / 2} width={width} height={rowH} className="rs-hit" />
              <line x1={x0} x2={x1} y1={y} y2={y} className="rs-axis" />
              <path d={d} fill={`url(#rs-${row.tone}-s)`} className="rs-stream" />
              <circle cx={8} cy={y} r={4.5} fill={PAPER[row.tone][0]} />
              <text x={20} y={y + 4.5} className="dc-row">
                {row.r.label}
              </text>
              {row.shares.map((s, i) => {
                if (!covered[i]) return null;
                const h = half * (s / maxShare);
                return (
                  <text key={i} x={cx(i)} y={h > 7 ? y + 4 : y - Math.max(h, 1) - 4} className={`rs-val${h > 7 ? '' : ' out'}`}>
                    {Math.round(s * 100)}
                  </text>
                );
              })}
              <text x={width - 8} y={y + 4.5} className={`rs-trend ${tr.cls}`}>
                {tr.text}
              </text>
              <title>{`${row.r.label}：${row.counts.map((c, i) => `${buckets[i].label} ${c} 条`).join('，')}（点开看是哪些回答）`}</title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ------------------------------ 结论：卡片小图 ------------------------------ */

export function FindingViz({ viz, tone = 'neutral' }: { viz: FindingVizData; tone?: Tone }) {
  const W = 200;
  const H = 58;
  const id = `fv-${viz.kind}`;
  if (viz.kind === 'stack') {
    const stances = [...viz.stances].sort((p, q) => ORDER[p.tone] - ORDER[q.tone]);
    const n = viz.cols.length;
    const bw = Math.min(26, (W - 8 * (n - 1)) / n);
    const gap = n > 1 ? (W - bw * n) / (n - 1) : 0;
    const h = H - 16;
    return (
      <svg width={W} height={H} className="fv" aria-hidden="true">
        <PaperDefs id={id} />
        {viz.cols.map((col, i) => {
          let y = 0;
          return (
            <g key={i}>
              {stances.map((st) => {
                const sh = (col[st.key] ?? 0) * h;
                const r = (
                  <rect key={st.key} x={i * (bw + gap)} y={y + 0.5} width={bw} height={Math.max(0, sh - 1)} rx={2} fill={`url(#${id}-${st.tone}-v)`} opacity={st.key === viz.hi ? 1 : 0.28} />
                );
                y += sh;
                return r;
              })}
              {(i === 0 || i === n - 1) && (
                <text x={i === 0 ? 0 : W} y={H - 2} className="fv-label" style={{ textAnchor: i === 0 ? 'start' : 'end' }}>
                  {viz.labels[i]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    );
  }
  if (viz.kind === 'line') {
    const n = viz.values.length;
    const max = Math.max(0.01, ...viz.values);
    const px = (i: number) => 14 + (n === 1 ? 0 : (i * (W - 28)) / (n - 1));
    const py = (v: number) => 8 + (1 - v / max) * (H - 30);
    const pts = viz.values.map((v, i) => [px(i), py(v)] as [number, number]);
    const [a, b] = viz.hi;
    const deep = PAPER[tone][0];
    return (
      <svg width={W} height={H} className="fv" aria-hidden="true">
        <line x1={4} x2={W - 4} y1={py(0)} y2={py(0)} className="fv-base" />
        <path d={smooth(pts)} fill="none" stroke={PAPER[tone][1]} strokeWidth={2} />
        {b - a === 1 && <line x1={pts[a][0]} y1={pts[a][1]} x2={pts[b][0]} y2={pts[b][1]} stroke={deep} strokeWidth={3.2} strokeLinecap="round" />}
        {pts.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={viz.hi.includes(i) ? 3.6 : 2} fill={viz.hi.includes(i) ? deep : PAPER[tone][1]} />
        ))}
        {viz.hi.map((i) => (
          <text key={`v${i}`} x={pts[i][0]} y={pts[i][1] - 7 < 9 ? pts[i][1] + 15 : pts[i][1] - 7} className="fv-val" style={{ fill: deep }}>
            {Math.round(viz.values[i] * 100)}%
          </text>
        ))}
        {[0, n - 1].map((i) => (
          <text key={`l${i}`} x={i === 0 ? 0 : W} y={H - 2} className="fv-label" style={{ textAnchor: i === 0 ? 'start' : 'end' }}>
            {viz.labels[i]}
          </text>
        ))}
      </svg>
    );
  }
  const rows = [
    { label: '按回答数', v: viz.count, strong: false },
    { label: '按赞同票', v: viz.votes, strong: true },
  ];
  return (
    <svg width={W} height={H} className="fv" aria-hidden="true">
      <PaperDefs id={id} />
      {rows.map((r, k) => (
        <g key={r.label} transform={`translate(0 ${6 + k * 26})`}>
          <text x={0} y={12} className="fv-row">
            {r.label}
          </text>
          <rect x={58} y={2} width={W - 96} height={12} rx={2} className="fv-track" />
          <rect x={58} y={2} width={Math.max(2, (W - 96) * r.v)} height={12} rx={2} fill={r.strong ? PAPER[tone][0] : PAPER[tone][1]} />
          <text x={W} y={12} className="fv-num" style={{ fill: r.strong ? PAPER[tone][0] : undefined }}>
            {Math.round(r.v * 100)}%
          </text>
        </g>
      ))}
    </svg>
  );
}
