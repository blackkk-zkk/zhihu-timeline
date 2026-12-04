import { useMemo } from 'react';

/**
 * 长河的两种画法，几何相同，只换笔法：
 * - flow     流光（主版本）：饱和的发光色带，每种立场一深一亮两色；色带里有顺水流的细光纹，外缘两层辉光，
 *            边缘是发光的光丝，上面有稀疏的光痕慢慢流过
 * - filament 丝线：不铺色块，用顺河势的细线织成，窄处线更密；几条线上有流动的光痕
 */
export type RiverSkin = 'flow' | 'filament';
export const RIVER_SKINS: RiverSkin[] = ['flow', 'filament'];
export const SKIN_LABEL: Record<RiverSkin, string> = { flow: '流光', filament: '丝线' };

type Tone = 'pos' | 'neutral' | 'neg';

/** 流光的配色：[深色, 亮色]。中间立场用冷银色，不和代表「此刻」的金色撞 */
const FLOW: Record<Tone, [string, string]> = {
  pos: ['#2a74ff', '#9ad1ff'],
  neutral: ['#7f89a0', '#dfe5ef'],
  neg: ['#ff5a2e', '#ffb18a'],
};
/** 丝线的线色 */
const THREAD: Record<Tone, string> = { pos: '#6aaaff', neutral: '#c2c8d4', neg: '#ff8f63' };

interface Band {
  top: number[];
  bot: number[];
}

interface Props {
  skin: RiverSkin;
  bands: Band[];
  tones: Tone[]; // 与 bands 一一对应，自上而下
  focus?: number; // 高亮的色带下标；其余色带压暗
  area: (top: number[], bot: number[]) => string;
  line: (ys: number[]) => string;
}

const LINES_PER_BAND = 13;
const SHEEN = [0.18, 0.38, 0.62, 0.82]; // 流光色带里细光纹的位置（占带宽的比例）

const lerp = (b: Band, f: number) => b.top.map((t, i) => t + f * (b.bot[i] - t));

export function RiverBody({ skin, bands, tones, focus, area, line }: Props) {
  const outer = useMemo(() => ({ top: bands[0].top, bot: bands[bands.length - 1].bot }), [bands]);
  const dim = (k: number) => (focus === undefined || focus === k ? 1 : 0.18);

  const sheen = useMemo(
    () => (skin === 'flow' ? bands.map((b) => SHEEN.map((f) => line(lerp(b, f)))) : []),
    [skin, bands, line],
  );
  const threads = useMemo(() => {
    if (skin !== 'filament') return [];
    return bands.map((b) =>
      Array.from({ length: LINES_PER_BAND }, (_, j) => {
        const f = (j + 0.5) / LINES_PER_BAND;
        return { d: line(lerp(b, f)), o: 0.3 + 0.62 * Math.sin(Math.PI * f), flow: j % 6 === 3 };
      }),
    );
  }, [skin, bands, line]);

  const glowDefs = (
    <>
      <filter id="rb-bloom" x="-20%" y="-80%" width="140%" height="260%">
        <feGaussianBlur stdDeviation="11" />
      </filter>
      <filter id="rb-bloom-wide" x="-20%" y="-150%" width="140%" height="400%">
        <feGaussianBlur stdDeviation="30" />
      </filter>
      <filter id="rb-filament" x="-5%" y="-50%" width="110%" height="200%">
        <feGaussianBlur stdDeviation="1.4" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </>
  );

  if (skin === 'flow') {
    return (
      <g className="river-body flow">
        <defs>
          {glowDefs}
          {tones.map((tn, k) => (
            <linearGradient key={k} id={`rb-flow-${k}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={FLOW[tn][1]} stopOpacity="0.95" />
              <stop offset="0.3" stopColor={FLOW[tn][0]} stopOpacity="0.92" />
              <stop offset="0.75" stopColor={FLOW[tn][0]} stopOpacity="0.8" />
              <stop offset="1" stopColor={FLOW[tn][1]} stopOpacity="0.85" />
            </linearGradient>
          ))}
        </defs>
        {/* 河身先垫一层黑，辉光只从外缘透出来，不会把河心烧白 */}
        <g filter="url(#rb-bloom-wide)" opacity="0.42">
          {bands.map((b, k) => (
            <path key={k} d={area(b.top, b.bot)} fill={FLOW[tones[k]][0]} />
          ))}
        </g>
        <g filter="url(#rb-bloom)" opacity="0.6">
          {bands.map((b, k) => (
            <path key={k} d={area(b.top, b.bot)} fill={FLOW[tones[k]][0]} />
          ))}
        </g>
        <path d={area(outer.top, outer.bot)} fill="#07080a" />
        {bands.map((b, k) => (
          <g key={k} className="rb-band" style={{ opacity: dim(k) }}>
            <path d={area(b.top, b.bot)} fill={`url(#rb-flow-${k})`} />
            {/* 顺水流的细光纹：像丝绸上的反光 */}
            {sheen[k].map((d, j) => (
              <path key={j} d={d} fill="none" stroke={FLOW[tones[k]][1]} strokeWidth={0.7} strokeOpacity={j % 2 ? 0.22 : 0.34} className="rb-sheen" />
            ))}
          </g>
        ))}
        {/* 光丝：每条色带的上沿，以及最外侧下沿 */}
        <g filter="url(#rb-filament)" fill="none">
          {bands.map((b, k) => (
            <path key={k} d={line(b.top)} stroke={FLOW[tones[k]][1]} strokeWidth={k === 0 ? 1.5 : 1} strokeOpacity={0.95 * dim(k)} />
          ))}
          <path d={line(outer.bot)} stroke={FLOW[tones[tones.length - 1]][1]} strokeWidth={1.5} strokeOpacity={0.95} />
        </g>
        <g fill="none" className="rb-flowlines">
          <path d={line(outer.top)} stroke="#fffaf0" strokeWidth={1.6} />
          <path d={line(outer.bot)} stroke="#fffaf0" strokeWidth={1.6} />
          {bands.slice(1).map((b, k) => (
            <path key={k} d={line(b.top)} stroke="#fffaf0" strokeWidth={1.1} />
          ))}
        </g>
      </g>
    );
  }

  // 丝线
  return (
    <g className="river-body filament" fill="none">
      <defs>{glowDefs}</defs>
      <g filter="url(#rb-bloom-wide)" opacity="0.2">
        {bands.map((b, k) => (
          <path key={k} d={area(b.top, b.bot)} fill={THREAD[tones[k]]} />
        ))}
      </g>
      {bands.map((b, k) => (
        <g key={k} className="rb-band" style={{ opacity: dim(k) }}>
          <path d={area(b.top, b.bot)} fill={THREAD[tones[k]]} fillOpacity={0.07} />
          <g filter="url(#rb-filament)">
            {threads[k].map((t, j) => (
              <path key={j} d={t.d} stroke={THREAD[tones[k]]} strokeWidth={0.75} strokeOpacity={t.o} />
            ))}
          </g>
        </g>
      ))}
      <g filter="url(#rb-filament)">
        <path d={line(outer.top)} stroke="#efe9dc" strokeWidth={1.1} strokeOpacity={0.85} />
        <path d={line(outer.bot)} stroke="#efe9dc" strokeWidth={1.1} strokeOpacity={0.85} />
      </g>
      <g className="rb-flowlines">
        {threads.flatMap((band, k) => band.filter((t) => t.flow).map((t, j) => <path key={`${k}-${j}`} d={t.d} stroke="#fffaf0" strokeWidth={1.2} />))}
      </g>
    </g>
  );
}
