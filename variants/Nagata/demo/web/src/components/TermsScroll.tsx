import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AnswerRef, Bucket, EraTerm, Stance, Timeline } from '../types';
import { answersIn } from '../lib/analysis';
import { PAPER } from '../lib/palette';

/**
 * 01 时代词汇长卷：每个时段一栏。
 * - 正中是这一段最特有的词（年度词），特大号渐变字；其余的词按「特有程度」大小错落围在上下
 * - 颜色 = 用这个词的回答多半站哪一边（六成以上同一立场才上色，否则用墨色，表示各方都在用）
 * - 跨时段反复出现的同一个词用金线连起来；悬停一个词，其他时段里的它一起亮起，其余变淡
 * - 年度词背后一团同色光晕（灰色立场和「各方都在用」用暖金色，免得像一团污渍）
 * - 滚到这里时按时段依次浮现（系统设了「减少动态效果」时直接显示）
 */
type Tone = Stance['tone'] | 'mixed';

interface Word {
  key: string; // `${桶序号}:${词}`
  term: EraTerm;
  bi: number; // 在 buckets 里的序号
  tone: Tone;
  users: AnswerRef[];
  mix: { st: Stance; n: number }[];
}

const INK: [string, string] = ['#1c1b18', '#6b665c'];
const ORDER = { pos: 0, neutral: 1, neg: 2 } as const;
const colors = (tone: Tone): [string, string] => (tone === 'mixed' ? INK : PAPER[tone]);

/** 每个词固定的小幅上下错位，让词群看起来是「云」而不是一行行排版 */
function jitter(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 9) - 4) * 0.9;
}

/** 元素相对容器的位置（沿 offsetParent 累加，不受浮现动画的 transform 影响） */
function posIn(el: HTMLElement, host: HTMLElement) {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = el;
  while (n && n !== host) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** 词宽估算：汉字按 1 个字号，其余按 0.62 个字号 */
const textWidth = (s: string, size: number) => [...s].reduce((w, c) => w + (/[⺀-鿿]/.test(c) ? 1 : 0.62), 0) * size;

function classify(t: Timeline, b: Bucket, bi: number, term: EraTerm): Word {
  const ids = new Set(term.evidence);
  const users = answersIn(t, b).filter((a) => ids.has(a.id) || a.quote.includes(term.term) || a.gist?.includes(term.term));
  const stances = [...t.stances].sort((p, q) => ORDER[p.tone] - ORDER[q.tone]);
  const mix = stances.map((st) => ({ st, n: users.filter((a) => a.stance === st.key).length })).filter((x) => x.n > 0);
  const top = [...mix].sort((p, q) => q.n - p.n)[0];
  const tone: Tone = top && users.length && top.n / users.length >= 0.6 ? top.st.tone : 'mixed';
  return { key: `${bi}:${term.term}`, term, bi, tone, users, mix };
}

interface Props {
  t: Timeline;
  buckets: Bucket[];
  terms: Record<string, EraTerm[]>;
  selected: number;
  onPick: (i: number) => void;
  onTerm: (i: number, term: EraTerm) => void;
}

export function TermsScroll({ t, buckets, terms, selected, onPick, onTerm }: Props) {
  const panels = useMemo(
    () =>
      buckets
        .map((b, bi) => ({
          b,
          bi,
          words: [...(terms[b.key] ?? [])]
            .sort((p, q) => q.lift - p.lift)
            .slice(0, 9)
            .map((term) => classify(t, b, bi, term)),
        }))
        .filter((p) => p.words.length),
    [t, buckets, terms],
  );
  const box = useRef<HTMLDivElement>(null);
  const els = useRef<Record<string, HTMLElement | null>>({});
  const [width, setWidth] = useState(1000);
  const [links, setLinks] = useState<{ term: string; d: string; tone: Tone }[]>([]);
  const [hot, setHot] = useState<{ word: Word; x: number; y: number } | null>(null);
  const [phase, setPhase] = useState<'idle' | 'armed' | 'in'>('idle');
  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => {
    document.fonts?.ready.then(() => setFontsReady(true));
  }, []);

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 浮现动画：只在还没滚到时「布置」，滚进视野再播放；减少动态效果时不布置
  useEffect(() => {
    const el = box.current!;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.85) return;
    setPhase('armed');
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setPhase('in');
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const stacked = width < 720;
  const panelW = stacked ? width : width / Math.max(1, panels.length);

  // 金线：同一个词在后面某个时段再次出现，连到它下一次出现的位置
  useLayoutEffect(() => {
    if (stacked) return setLinks([]);
    const host = box.current!;
    const out: typeof links = [];
    panels.forEach((p, k) => {
      for (const w of p.words) {
        const next = panels.slice(k + 1).find((q) => q.words.some((x) => x.term.term === w.term.term));
        if (!next) continue;
        const ea = els.current[w.key];
        const eb = els.current[`${next.bi}:${w.term.term}`];
        if (!ea || !eb) continue;
        const a = posIn(ea, host);
        const b = posIn(eb, host);
        const x0 = a.x + a.w + 4;
        const y0 = a.y + a.h / 2;
        const x1 = b.x - 4;
        const y1 = b.y + b.h / 2;
        const mx = (x0 + x1) / 2;
        out.push({ term: w.term.term, d: `M${x0} ${y0} C${mx} ${y0} ${mx} ${y1} ${x1} ${y1}`, tone: w.tone });
      }
    });
    setLinks(out);
  }, [panels, width, stacked, fontsReady]);

  const enter = (w: Word, e: React.PointerEvent | React.FocusEvent) => {
    const host = box.current!.getBoundingClientRect();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setHot({ word: w, x: r.left + r.width / 2 - host.left, y: r.bottom - host.top });
  };
  const leave = () => setHot(null);

  const wordButton = (w: Word, size: number, delay: number) => {
    const [deep, light] = colors(w.tone);
    return (
      <button
        key={w.key}
        ref={(el) => {
          els.current[w.key] = el;
        }}
        type="button"
        className={`ts-word${hot?.word.term.term === w.term.term ? ' hot' : ''}`}
        style={
          {
            fontSize: size,
            color: deep,
            '--o': 0.55 + 0.45 * Math.min(1, w.term.answers / 8),
            top: jitter(w.term.term),
            '--d': `${delay}s`,
            '--light': light,
          } as React.CSSProperties
        }
        aria-label={`${w.term.term}：${w.term.answers} 条回答提到，是其他时段的 ${w.term.lift.toFixed(1)} 倍${w.term.gloss ? `，${w.term.gloss}` : ''}`}
        onPointerEnter={(e) => enter(w, e)}
        onPointerLeave={leave}
        onFocus={(e) => enter(w, e)}
        onBlur={leave}
        onClick={() => onTerm(w.bi, w.term)}
      >
        {w.term.term}
      </button>
    );
  };

  return (
    <div
      ref={box}
      className={`ts ts-${phase}${hot ? ' hovering' : ''}${stacked ? ' stacked' : ''}`}
      style={{ gridTemplateColumns: stacked ? '1fr' : `repeat(${panels.length}, minmax(0, 1fr))` }}
    >
      <svg className="ts-links" width={width} height="100%" aria-hidden="true">
        {links.map((l, i) => (
          <path key={i} d={l.d} className={`ts-link${hot?.word.term.term === l.term ? ' hot' : ''}`} />
        ))}
      </svg>

      {panels.map((p, k) => {
        const [head, ...rest] = p.words;
        const [deep, light] = colors(head.tone);
        const headSize = Math.max(26, Math.min(stacked ? 56 : 64, (panelW - 36) / Math.max(1.6, textWidth(head.term.term, 1))));
        const maxLift = head.term.lift;
        const sizeOf = (w: Word) => Math.min(15 + 13 * Math.sqrt(w.term.lift / maxLift), (panelW - 30) / Math.max(1, textWidth(w.term.term, 1)));
        // 其余的词交替放在年度词上下，让年度词落在词云中间
        const above = rest.filter((_, j) => j % 2 === 1);
        const below = rest.filter((_, j) => j % 2 === 0);
        const base = k * 0.28;
        return (
          <section key={p.b.key} className={`ts-panel${p.bi === selected ? ' on' : ''}`}>
            <span className="ts-water" aria-hidden="true">
              {p.b.label}
            </span>
            <button type="button" className="ts-period" onClick={() => onPick(p.bi)}>
              {p.b.label}
            </button>
            <div className="ts-stage">
              <div className="ts-cloud">{above.map((w, j) => wordButton(w, sizeOf(w), base + 0.25 + j * 0.06))}</div>
              <div className="ts-head">
                <span className="ts-glow" style={{ background: `radial-gradient(closest-side, ${head.tone === 'pos' || head.tone === 'neg' ? light : '#f2dca6'}, transparent)` }} aria-hidden="true" />
                <span className="ts-tag">年度词</span>
                <button
                  ref={(el) => {
                    els.current[head.key] = el;
                  }}
                  type="button"
                  className={`ts-word ts-headword${hot?.word.term.term === head.term.term ? ' hot' : ''}`}
                  style={
                    {
                      fontSize: headSize,
                      backgroundImage: `linear-gradient(175deg, ${light} -25%, ${deep} 62%)`,
                      '--d': `${base}s`,
                    } as React.CSSProperties
                  }
                  aria-label={`年度词 ${head.term.term}：${head.term.answers} 条回答提到，是其他时段的 ${head.term.lift.toFixed(1)} 倍${head.term.gloss ? `，${head.term.gloss}` : ''}`}
                  onPointerEnter={(e) => enter(head, e)}
                  onPointerLeave={leave}
                  onFocus={(e) => enter(head, e)}
                  onBlur={leave}
                  onClick={() => onTerm(head.bi, head.term)}
                >
                  {head.term.term}
                </button>
                <span className="ts-meta" style={{ '--d': `${base + 0.15}s` } as React.CSSProperties}>
                  ×{head.term.lift.toFixed(1)} · {head.term.answers} 条回答
                </span>
              </div>
              <div className="ts-cloud">{below.map((w, j) => wordButton(w, sizeOf(w), base + 0.22 + j * 0.06))}</div>
            </div>
          </section>
        );
      })}

      {hot && (
        <div className="ts-tip" style={{ left: Math.min(Math.max(hot.x - 130, 0), width - 260), top: hot.y + 10 }}>
          <b>
            {hot.word.term.term}
            <small>{buckets[hot.word.bi].label}</small>
          </b>
          {hot.word.term.gloss && <span className="ts-tip-gloss">{hot.word.term.gloss}</span>}
          <span>
            这一段 {hot.word.term.answers} 条回答提到它，是其他时段的 <em>{hot.word.term.lift.toFixed(1)} 倍</em>
          </span>
          {hot.word.mix.length > 0 && (
            <>
              <span className="ts-tip-bar">
                {hot.word.mix.map(({ st, n }) => (
                  <i key={st.key} style={{ flexGrow: n, background: `linear-gradient(180deg, ${PAPER[st.tone][1]}, ${PAPER[st.tone][0]})` }} />
                ))}
              </span>
              <span className="ts-tip-mix">
                能看到原话的 {hot.word.users.length} 条：
                {hot.word.mix.map(({ st, n }) => `${st.label} ${n}`).join(' · ')}
              </span>
            </>
          )}
          <span className="muted">点开看是谁在什么语境里说它</span>
        </div>
      )}
    </div>
  );
}
