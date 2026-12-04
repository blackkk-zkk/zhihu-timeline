import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import type { AnswerRef, GoldQuote, Stance, Timeline } from '../types';
import { voteText } from '../lib/stats';
import { answerLines } from '../lib/text';
import { RiverBody, type RiverSkin } from './RiverBody';

/**
 * 「长河」：话题页主视觉（暗场·金）。
 * - 横轴是连续的时间，所有回答汇成一条河：河宽 = 当时收录的回答多少，色带 = 立场比例；每条回答是河里的一粒光点
 * - 金色只表示「此刻」：可拖动的播放头、它周围的取景框，以及它最近经过的那句金句
 * - 和河的交互：
 *   · 鼠标在河上移动 → 探针读出那一刻的时间、回答数和立场构成，并高亮指着的那条立场色带；点一下把此刻移过去
 *   · 在时间轴上拖一段 → 放大那段时间；双击河面 → 就地放大；「全部时间」恢复
 *   · 河下方「此刻的回答」随播放头更新，全文可读，可以横向滑动
 *   · 键盘：← → 移动一个月（加 Shift 一年），空格播放，Esc 恢复全部时间
 */

/** 立场的代表色（图例、提示、回答卡片用），与流光画法的色系一致 */
export const RIVER_TONE = { pos: '#5ea4ff', neutral: '#b6bdcb', neg: '#ff8a5c' } as const;
const BAND_ORDER = { pos: 0, neutral: 1, neg: 2 } as const; // 自上而下

const DAY = 86400;
const PAD = 28;
const CARD_H = 138;
const CARD_GAP = 12;
const HALF = 92; // 河最宽时的半宽
const N = 300; // 采样点数
const STRIP_H = 200;

export const timeOf = (a: Pick<AnswerRef, 'approxAt' | 'createdAt' | 'year'>) =>
  Date.parse(a.approxAt ?? a.createdAt ?? `${a.year}-07-01T00:00:00Z`) / 1000;
export const chinaYear = (sec: number) => new Date((sec + 8 * 3600) * 1000).getUTCFullYear();
const chinaParts = (sec: number) => {
  const d = new Date((sec + 8 * 3600) * 1000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
};
const monthStart = (y: number, m: number) => Date.UTC(y, m, 1) / 1000 - 8 * 3600;
export const ym = (sec: number) => {
  const { y, m } = chinaParts(sec);
  return `${y}.${String(m + 1).padStart(2, '0')}`;
};
/** 由回答编号决定的稳定伪随机数：光点在色带里错落，刷新也不跳 */
const hash01 = (id: string) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

interface Props {
  t: Timeline;
  cursor: number; // 播放头时间（Unix 秒）
  playing?: boolean;
  touched?: boolean; // 用户动过播放头之后，没被照亮的金句暗下去
  answerId?: string; // 当前选中的回答
  focusStance?: string; // 外部（图例）指定要高亮的立场
  skin?: RiverSkin;
  onCursor: (sec: number) => void;
  onSelectAnswer: (id: string) => void; // 单击：只选中（播放头移过去），页面不滚动
  onOpenDetail: (id: string) => void; // 「详情」：选中并滚到下方「这一年」面板
  onTogglePlay?: () => void;
}

interface Placed {
  g: GoldQuote;
  at: number;
  x: number;
  y: number;
  w: number;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(1100);
  useEffect(() => {
    // 元素暂时不可见时会量到 0：忽略，保留上一次的宽度
    const ro = new ResizeObserver(([entry]) => entry.contentRect.width > 0 && setWidth(entry.contentRect.width));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export function EraTimeline({ t, cursor, playing, touched, answerId, focusStance, skin = 'flow', onCursor, onSelectAnswer, onOpenDetail, onTogglePlay }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const stripRef = useRef<HTMLDivElement>(null);
  const [hoverDot, setHoverDot] = useState<string | null>(null);
  const [probe, setProbe] = useState<{ x: number; y: number } | null>(null);
  const [brush, setBrush] = useState<{ x0: number; x1: number } | null>(null);
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const drag = useRef<'head' | 'brush' | null>(null);

  const narrow = width < 720;
  const tiers = narrow ? 1 : 2;
  const riverTop = tiers * (CARD_H + CARD_GAP) + 30;
  const riverY = riverTop + HALF;
  const axisY = riverY + HALF + 30;
  const stripTop = axisY + 58;
  const height = stripTop + STRIP_H + 6;

  // 换话题时恢复全部时间
  useEffect(() => setZoom(null), [t]);

  const tone = (key?: string) => t.stances.find((s) => s.key === key)?.tone ?? 'neutral';
  const answers = useMemo(() => Object.values(t.answers).map((a) => ({ a, at: timeOf(a) })), [t]);
  const stancesTopDown = useMemo(() => [...t.stances].sort((p, q) => BAND_ORDER[p.tone] - BAND_ORDER[q.tone]), [t]);
  const full = useMemo(() => {
    const times = answers.map((x) => x.at);
    const lo = Math.min(...times);
    const hi = Math.max(...times);
    const pad = Math.max((hi - lo) * 0.025, 20 * DAY);
    return [lo - pad, hi + pad] as const;
  }, [answers]);
  const [t0, t1] = zoom ?? full;
  const span = t1 - t0;
  // 「此刻」取景框的半宽：全景时一个半月，放大后随视野缩小
  const lens = clamp(span / 30, 7 * DAY, 45 * DAY);

  const geo = useMemo(() => {
    const x = (sec: number) => PAD + ((sec - t0) / (t1 - t0)) * (width - PAD * 2);
    const sec = (px: number) => t0 + ((px - PAD) / (width - PAD * 2)) * (t1 - t0);
    const sigma = Math.max((t1 - t0) / 48, 3 * DAY);

    // 每个立场在每个采样点的核密度
    const xs = Array.from({ length: N }, (_, i) => t0 + ((t1 - t0) * i) / (N - 1));
    const dens: Record<string, number[]> = Object.fromEntries(t.stances.map((s) => [s.key, new Array(N).fill(0)]));
    for (const { a, at } of answers) {
      if (at < t0 - 4 * sigma || at > t1 + 4 * sigma) continue;
      const d = dens[a.stance ?? ''] ?? dens[t.stances[0].key];
      for (let i = 0; i < N; i++) {
        const z = (xs[i] - at) / sigma;
        if (z > -4 && z < 4) d[i] += Math.exp(-0.5 * z * z);
      }
    }
    const total = xs.map((_, i) => t.stances.reduce((sum, s) => sum + dens[s.key][i], 0));
    const maxTotal = Math.max(...total, 1e-9);
    const half = total.map((v) => HALF * Math.sqrt(v / maxTotal)); // 平方根压缩：爆发期不至于把细流压没

    const bands = stancesTopDown.map(() => ({ top: new Array<number>(N), bot: new Array<number>(N) }));
    for (let i = 0; i < N; i++) {
      let y = riverY - half[i];
      stancesTopDown.forEach((s, k) => {
        const h = total[i] > 0 ? (2 * half[i] * dens[s.key][i]) / total[i] : 0;
        bands[k].top[i] = y;
        bands[k].bot[i] = y + h;
        y += h;
      });
    }
    const px = xs.map(x);
    const line = (ys: number[]) => px.map((p, i) => `${i ? 'L' : 'M'}${p.toFixed(1)} ${ys[i].toFixed(1)}`).join('');
    const area = (top: number[], bot: number[]) =>
      line(top) + px.map((_, i) => `L${px[N - 1 - i].toFixed(1)} ${bot[N - 1 - i].toFixed(1)}`).join('') + 'Z';
    const idx = (s2: number) => clamp(Math.round(((s2 - t0) / (t1 - t0)) * (N - 1)), 0, N - 1);

    const topByYear = new Map<number, Set<string>>();
    for (const { a } of answers) {
      if (topByYear.has(a.year)) continue;
      const top = answers
        .filter((y) => y.a.year === a.year && (y.a.voteup ?? 0) >= 10)
        .sort((p, q) => q.a.voteup! - p.a.voteup!)
        .slice(0, 3);
      topByYear.set(a.year, new Set(top.map((y) => y.a.id)));
    }
    const dots = answers
      .filter(({ at }) => at >= t0 && at <= t1)
      .map(({ a, at }) => {
        const k = Math.max(0, stancesTopDown.findIndex((s) => s.key === a.stance));
        const i = idx(at);
        const y0 = bands[k].top[i];
        const y1 = bands[k].bot[i];
        return { a, at, x: x(at), y: y0 + (y1 - y0) * (0.18 + 0.64 * hash01(a.id)), top: topByYear.get(a.year)!.has(a.id) };
      });

    // 刻度：按视野选步长（1、2、3、6、12 个月），相邻标签至少隔 72 像素
    const pxPerMonth = ((width - PAD * 2) / span) * 30.4 * DAY;
    const step = span > 2.5 * 365 * DAY ? 12 : ([1, 2, 3, 6, 12].find((m) => m * pxPerMonth >= 80) ?? 12);
    const ticks: { label: string; x: number; major: boolean }[] = [];
    const start = chinaParts(t0);
    for (let k = start.y * 12 + start.m + 1; ; k++) {
      const yy = Math.floor(k / 12);
      const mm = k % 12;
      const s2 = monthStart(yy, mm);
      if (s2 > t1) break;
      if (k % step !== 0) continue;
      const xx = x(s2);
      if (xx > width - PAD - 36) continue;
      ticks.push({ label: step >= 12 ? String(yy) : `${yy}.${String(mm + 1).padStart(2, '0')}`, x: xx, major: mm === 0 });
    }
    if (!ticks.length || ticks[0].x - PAD > 80) ticks.unshift({ label: step >= 12 ? String(start.y) : ym(t0), x: PAD, major: true });

    // 超过十个月没有回答的地方标「空档」
    const gaps: { x0: number; x1: number }[] = [];
    let open = -1;
    total.forEach((v, i) => {
      const empty = v / maxTotal < 0.02;
      if (empty && open < 0) open = i;
      if ((!empty || i === N - 1) && open >= 0) {
        if (xs[i] - xs[open] > 300 * DAY) gaps.push({ x0: px[open], x1: px[i] });
        open = -1;
      }
    });

    return { x, sec, idx, bands, area, line, dots, ticks, gaps };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, width, riverY, stancesTopDown, t0, t1]);

  const dotById = useMemo(() => new Map(geo.dots.map((d) => [d.a.id, d])), [geo]);

  const quotes = useMemo(
    () => (t.goldQuotes ?? []).map((g) => ({ g, at: timeOf(t.answers[g.answerId]) })).sort((p, q) => p.at - q.at),
    [t],
  );
  // 刚被单击的那一句：播放头还停在它的时刻时优先点亮它（同一回答可能有好几句，时间相同）
  const [clicked, setClicked] = useState<GoldQuote | null>(null);
  const clickedAt = clicked ? quotes.find((q) => q.g === clicked)?.at : undefined;
  const lit =
    clicked && clickedAt !== undefined && Math.abs(clickedAt - cursor) < DAY
      ? { g: clicked, at: clickedAt }
      : ([...quotes].reverse().find((q) => q.at <= cursor + DAY) ?? quotes[0]);

  // 金句卡片：河上方两层，按赞同数优先摆，摆不下的不画；窄屏只摆被照亮的那句
  const cards = useMemo<Placed[]>(() => {
    if (narrow) return lit ? [{ g: lit.g, at: lit.at, x: PAD, y: 0, w: width - PAD * 2 }] : [];
    const w = 232;
    const slots = [0, CARD_H + CARD_GAP];
    const placed: Placed[] = [];
    const order = quotes.filter((q) => q.at >= t0 && q.at <= t1).sort((p, q) => (q.g.voteup ?? -1) - (p.g.voteup ?? -1) || p.at - q.at);
    for (const { g, at } of order) {
      const x = clamp(geo.x(at) - w / 2, PAD, width - PAD - w);
      for (const y of slots) {
        if (!placed.some((c) => c.y === y && x < c.x + c.w + 10 && c.x < x + w + 10)) {
          placed.push({ g, at, x, y, w });
          break;
        }
      }
    }
    return placed.sort((p, q) => p.at - q.at);
  }, [quotes, geo, width, narrow, lit, t0, t1]);

  // 「此刻」：播放头取景框里的回答，赞同多的在前；当前金句排第一
  const nowList = useMemo(() => {
    const inLens = answers.filter(({ at }) => Math.abs(at - cursor) <= lens).sort((p, q) => (q.a.voteup ?? -1) - (p.a.voteup ?? -1) || p.at - q.at);
    const litId = lit && Math.abs(lit.at - cursor) <= Math.max(lens, 120 * DAY) ? lit.g.answerId : undefined;
    const rest = inLens.filter(({ a }) => a.id !== litId).map(({ a, at }) => ({ a, at, gold: undefined as GoldQuote | undefined }));
    return litId ? [{ a: t.answers[litId], at: lit!.at, gold: lit!.g }, ...rest] : rest;
  }, [answers, cursor, lens, lit, t]);
  const mix = (list: { a: AnswerRef }[]) =>
    t.stances.map((s) => ({ s, n: list.filter((x) => x.a.stance === s.key).length }));

  // 当前选中的回答滚进回答栏的视野
  // 只横向滚动回答栏本身；不用 scrollIntoView，否则整页也会跟着纵向滚动
  useEffect(() => {
    const strip = stripRef.current;
    if (!answerId || !strip) return;
    const el = strip.querySelector<HTMLElement>(`[data-id="${answerId}"]`);
    if (!el) return;
    const left = el.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft;
    strip.scrollTo({ left: Math.max(0, left - (strip.clientWidth - el.clientWidth) / 2), behavior: 'smooth' });
  }, [answerId, nowList]);
  // 播放头移动时，回答栏回到开头
  useEffect(() => {
    if (!answerId) stripRef.current?.scrollTo({ left: 0 });
  }, [cursor, answerId]);

  // 回答栏：鼠标滚轮横向滑动（原生监听，才能阻止页面跟着滚）
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 && e.deltaY > 0;
      if (atStart || atEnd) return; // 到头了就把滚动还给页面
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /* ---------- 指针 ---------- */
  const local = (e: { clientX: number; clientY: number }) => {
    const box = ref.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const inRiver = (y: number) => y >= riverTop - 24 && y < axisY - 12;
  const onAxis = (y: number) => y >= axisY - 12 && y <= axisY + 30;
  const toCursor = (x: number) => onCursor(clamp(geo.sec(x), t0, t1));

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('.river-card, .river-dot, .river-strip, .river-zoom')) return;
    const p = local(e);
    if (onAxis(p.y)) {
      drag.current = 'brush';
      setBrush({ x0: p.x, x1: p.x });
    } else if (inRiver(p.y)) {
      drag.current = 'head';
      toCursor(p.x);
    } else return;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const p = local(e);
    if (drag.current === 'head') toCursor(p.x);
    else if (drag.current === 'brush') setBrush((b) => (b ? { ...b, x1: clamp(p.x, PAD, width - PAD) } : b));
    setProbe(inRiver(p.y) && p.x >= PAD && p.x <= width - PAD && !(e.target as Element).closest('.river-card, .river-strip') ? p : null);
  };
  const onPointerUp = () => {
    if (drag.current === 'brush' && brush) {
      const a = Math.min(brush.x0, brush.x1);
      const b = Math.max(brush.x0, brush.x1);
      if (b - a > 16) setZoom([geo.sec(a), geo.sec(b)]);
      else toCursor(a);
    }
    drag.current = null;
    setBrush(null);
  };
  const zoomAt = (x: number) => {
    const c = geo.sec(x);
    const w = Math.max(span / 3, 25 * DAY);
    const a = clamp(c - w / 2, full[0], full[1] - w);
    setZoom([a, a + w]);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const stepSec = (e.shiftKey ? 365 : 30) * DAY;
    if (e.key === 'ArrowLeft') onCursor(clamp(cursor - stepSec, full[0], full[1]));
    else if (e.key === 'ArrowRight') onCursor(clamp(cursor + stepSec, full[0], full[1]));
    else if (e.key === 'Home') onCursor(full[0]);
    else if (e.key === 'End') onCursor(full[1]);
    else if (e.key === ' ') onTogglePlay?.();
    else if (e.key === 'Escape') setZoom(null);
    else return;
    e.preventDefault();
  };

  // 探针：读数与指着的色带
  const probeInfo = useMemo(() => {
    if (!probe) return null;
    const sec = geo.sec(probe.x);
    const win = lens;
    const list = answers.filter(({ at }) => Math.abs(at - sec) <= win);
    const i = geo.idx(sec);
    const band = geo.bands.findIndex((b) => probe.y >= b.top[i] && probe.y <= b.bot[i]);
    return { sec, list, band: band >= 0 ? band : undefined };
  }, [probe, geo, answers, lens]);

  const focusIndex = focusStance !== undefined ? stancesTopDown.findIndex((s) => s.key === focusStance) : probeInfo?.band;
  const cx = geo.x(cursor);
  const headVisible = cursor >= t0 && cursor <= t1;
  const litDot = lit && dotById.get(lit.g.answerId);
  const pickedDot = answerId ? dotById.get(answerId) : undefined;
  const hovered = hoverDot ? dotById.get(hoverDot) : undefined;
  const nowMix = mix(nowList);
  const nowLead = [...nowMix].sort((p, q) => q.n - p.n)[0];

  return (
    <div
      className={`river skin-${skin}`}
      ref={ref}
      style={{ height }}
      tabIndex={0}
      role="group"
      aria-label={`${t.topic.title}：回答的长河。左右方向键移动此刻，空格播放，Esc 恢复全部时间`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => !drag.current && setProbe(null)}
      onDoubleClick={(e) => {
        const p = local(e);
        if (inRiver(p.y)) zoomAt(p.x);
      }}
      onKeyDown={onKeyDown}
    >
      <svg width={width} height={axisY + 40} aria-hidden="true">
        <defs>
          <filter id="river-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* 「此刻」取景框 */}
        {headVisible && (
          <rect x={geo.x(cursor - lens)} y={riverTop - 20} width={Math.max(2, geo.x(cursor + lens) - geo.x(cursor - lens))} height={HALF * 2 + 40} className="river-lens" />
        )}

        <line x1={PAD} x2={width - PAD} y1={riverY} y2={riverY} className="river-thread" />
        {geo.gaps.map((g) => (
          <text key={g.x0} x={(g.x0 + g.x1) / 2} y={riverY - 10} className="river-gap">
            空档
          </text>
        ))}

        <RiverBody skin={skin} bands={geo.bands} tones={stancesTopDown.map((s) => s.tone)} focus={focusIndex} area={geo.area} line={geo.line} />

        {geo.dots.map((d) => (
          <circle
            key={d.a.id}
            cx={d.x}
            cy={d.y}
            r={d.top ? 3.2 : d.a.dateSource === 'estimated' ? 1.6 : 2.1}
            className={`river-dot${d.a.dateSource === 'estimated' ? ' est' : ''}${d.top ? ' top' : ''}`}
            style={{ animationDelay: `${-hash01(d.a.id) * 4}s` }}
            filter={d.top ? 'url(#river-glow)' : undefined}
            onPointerEnter={() => setHoverDot(d.a.id)}
            onPointerLeave={() => setHoverDot(null)}
            onClick={() => onSelectAnswer(d.a.id)}
          />
        ))}
        {pickedDot && <circle cx={pickedDot.x} cy={pickedDot.y} r={7} className="river-picked" />}

        {playing && headVisible && <rect x={cx} y={0} width={Math.max(0, width - cx)} height={axisY + 1} className="river-future" />}

        {/* 金句引线 */}
        {cards.map((c) => {
          const d = dotById.get(c.g.answerId);
          if (!d) return null;
          const on = lit?.g === c.g;
          return <path key={`l${c.g.answerId}:${c.g.text.slice(0, 8)}`} d={`M${clamp(d.x, c.x + 14, c.x + c.w - 14)} ${c.y + CARD_H} L${d.x} ${d.y}`} className={`river-leader${on ? ' on' : touched ? ' dim' : ''}`} />;
        })}
        {litDot && <circle cx={litDot.x} cy={litDot.y} r={6.5} className="river-lit-ring" />}

        {/* 探针 */}
        {probe && probeInfo && !drag.current && <line x1={probe.x} x2={probe.x} y1={riverTop - 20} y2={axisY} className="river-probe" />}

        {/* 时间轴（可拖动放大） */}
        <rect x={PAD} y={axisY - 12} width={width - PAD * 2} height={42} className="river-axis-hit" />
        <line x1={PAD} x2={width - PAD} y1={axisY} y2={axisY} className="river-axis" />
        {geo.ticks.map((tk) => (
          <g key={`${tk.label}${tk.x}`}>
            <line x1={tk.x} x2={tk.x} y1={riverTop - 20} y2={axisY + 6} className={`river-year-line${tk.major ? ' major' : ''}`} />
            <text x={tk.x + 6} y={axisY + 22} className="river-year">
              {tk.label}
            </text>
          </g>
        ))}
        {brush && <rect x={Math.min(brush.x0, brush.x1)} y={riverTop - 20} width={Math.abs(brush.x1 - brush.x0)} height={axisY - riverTop + 40} className="river-brush" />}

        {headVisible && (
          <g className="river-head" transform={`translate(${cx} 0)`}>
            <line x1={0} x2={0} y1={riverTop - 26} y2={axisY} />
            <circle cx={0} cy={axisY} r={7} />
          </g>
        )}
      </svg>

      {/* 视野控制 */}
      {zoom && (
        <button type="button" className="river-zoom" style={{ top: riverTop - 22 }} onClick={() => setZoom(null)}>
          ↺ 全部时间 · 当前 {ym(t0)}–{ym(t1)}
        </button>
      )}

      {/* 探针读数：放在河上沿，随鼠标走，不出边界 */}
      {probe && probeInfo && !drag.current && !hovered && (
        <div
          className="river-probe-box"
          style={{ left: probe.x + 240 > width ? probe.x - 236 : probe.x + 16, top: clamp(probe.y - 86, riverTop - 20, axisY - 96) }}
        >
          <b>{ym(probeInfo.sec)}</b>
          <span>前后 {Math.round(lens / DAY)} 天 · {probeInfo.list.length} 条</span>
          {probeInfo.list.length > 0 && (
            <span className="river-mini">
              {mix(probeInfo.list).map(({ s, n }) => (
                <i key={s.key} style={{ flexGrow: n, background: RIVER_TONE[s.tone] }} />
              ))}
            </span>
          )}
          <em>
            {probeInfo.band !== undefined ? `${stancesTopDown[probeInfo.band].label} · ` : ''}点击把此刻移到这里
          </em>
        </div>
      )}

      {/* 金句卡片：悬停或聚焦时展开全文 */}
      {cards.map((c) => {
        const a = t.answers[c.g.answerId];
        const on = lit?.g === c.g;
        const rank = c.g.rankInYear && c.g.rankInYear <= 3 && (c.g.voteup ?? 0) >= 10 ? `当年第 ${c.g.rankInYear} 高赞` : voteText(c.g.voteup);
        const gist = answerLines(a).gist;
        const select = () => {
          setClicked(c.g);
          onSelectAnswer(c.g.answerId);
        };
        return (
          <div
            key={`${c.g.answerId}:${c.g.text.slice(0, 8)}${on ? '-on' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={`选中这句：${c.g.text}`}
            className={`river-card${on ? ' on' : touched ? ' dim' : ''}`}
            style={{ left: c.x, top: c.y, width: c.w, height: CARD_H }}
            onClick={select}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              e.stopPropagation();
              select();
            }}
          >
            <span className="river-card-head">
              <span className="river-card-time">
                {a.dateSource === 'estimated' ? `约 ${ym(c.at)}` : ym(c.at)}
                {rank && <em>{rank}</em>}
              </span>
              <button
                type="button"
                className="river-card-more"
                onClick={(e) => {
                  e.stopPropagation();
                  setClicked(c.g);
                  onOpenDetail(c.g.answerId);
                }}
              >
                详情 ↓
              </button>
            </span>
            <span className="river-card-text">{c.g.text}</span>
            {gist && <span className="river-card-gist">答主观点：{gist}</span>}
          </div>
        );
      })}

      {/* 悬停光点：完整摘句，不出边界 */}
      {hovered && (
        <div
          className="river-tip"
          style={{
            left: clamp(hovered.x + 14, 4, width - 292),
            ...(hovered.y > riverY ? { bottom: height - hovered.y + 12 } : { top: hovered.y + 14 }),
          }}
        >
          <div className="river-tip-meta">
            <b>{hovered.a.dateSource === 'estimated' ? `约 ${ym(hovered.at)}` : ym(hovered.at)}</b>
            <i style={{ background: RIVER_TONE[tone(hovered.a.stance)] }} />
            {t.stances.find((s) => s.key === hovered.a.stance)?.label}
            {typeof hovered.a.voteup === 'number' && <span>{voteText(hovered.a.voteup)}</span>}
          </div>
          {(() => {
            const { gist, excerpt } = answerLines(hovered.a);
            return (
              <>
                {gist && <p className="river-tip-gist">{gist}</p>}
                <p className={gist ? 'river-tip-excerpt' : ''}>{gist ? `「${excerpt}」` : excerpt}</p>
              </>
            );
          })()}
          <span className="river-tip-foot">{hovered.a.gist ? '上：观点概括（AI 整理）· 下：原文节选 · ' : '原文节选 · '}单击选中</span>
        </div>
      )}

      {/* 读数行 */}
      <div className="river-hud" style={{ top: axisY + 30 }}>
        <span>
          收录 {t.sample.total} 条 · {t.sample.estimated ?? 0} 条时间由编号推算 · 河宽 = 当时收录的回答数
        </span>
        {!narrow && <span className="river-hint">在河上移动看读数 · 点击移动此刻 · 在时间轴上拖动或双击河面可放大</span>}
      </div>

      {/* 此刻的回答 */}
      <div className="river-strip" style={{ top: stripTop, height: STRIP_H }}>
        <div className="river-strip-head">
          <b>此刻 {ym(cursor)}</b>
          <span>
            前后 {Math.round(lens / DAY)} 天 · {nowList.length} 条回答
            {nowLead && nowLead.n > 0 && nowList.length > 0 && ` · ${nowLead.s.label} ${Math.round((nowLead.n / nowList.length) * 100)}%`}
          </span>
          <span className="river-strip-nav">
            <button type="button" aria-label="向左" onClick={() => stripRef.current?.scrollBy({ left: -560, behavior: 'smooth' })}>
              ‹
            </button>
            <button type="button" aria-label="向右" onClick={() => stripRef.current?.scrollBy({ left: 560, behavior: 'smooth' })}>
              ›
            </button>
          </span>
        </div>
        <div className="river-strip-list" ref={stripRef}>
          {nowList.length === 0 && <p className="river-strip-empty">这段时间没有收录到回答。拖动播放头，或点「播放这几年」。</p>}
          {nowList.map(({ a, at, gold }) => (
            <div
              key={a.id}
              role="button"
              tabIndex={0}
              data-id={a.id}
              className={`river-answer${gold ? ' gold' : ''}${a.id === answerId ? ' on' : ''}`}
              onClick={() => onSelectAnswer(a.id)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                e.stopPropagation();
                onSelectAnswer(a.id);
              }}
            >
              <span className="river-answer-meta">
                <i style={{ background: RIVER_TONE[tone(a.stance)] }} />
                {a.dateSource === 'estimated' ? `约 ${ym(at)}` : ym(at)}
                {gold && <em>此刻金句</em>}
                {typeof a.voteup === 'number' && <span>{voteText(a.voteup)}</span>}
                <button
                  type="button"
                  className="river-answer-more"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDetail(a.id);
                  }}
                >
                  详情 ↓
                </button>
              </span>
              {(() => {
                const { gist, excerpt } = answerLines(a);
                if (gold)
                  return (
                    <>
                      <span className="river-answer-text">{gold.text}</span>
                      {gist && <span className="river-answer-gist">答主观点：{gist}</span>}
                    </>
                  );
                return gist ? (
                  <>
                    <span className="river-answer-gist main">{gist}</span>
                    <span className="river-answer-excerpt">「{excerpt}」</span>
                  </>
                ) : (
                  <span className="river-answer-text">{excerpt}</span>
                );
              })()}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function EraLegend({ stances, focus, onFocus }: { stances: Stance[]; focus?: string; onFocus?: (key?: string) => void }) {
  return (
    <div className="era-legend">
      {stances.map((s) => (
        <span
          key={s.key}
          className={`era-legend-stance${focus === s.key ? ' on' : ''}`}
          onPointerEnter={() => onFocus?.(s.key)}
          onPointerLeave={() => onFocus?.(undefined)}
        >
          <i style={{ background: RIVER_TONE[s.tone] }} />
          {s.label}
        </span>
      ))}
      <span>
        <i className="dot" />
        光点 = 一条回答
      </span>
      <span>
        <i className="glow" />
        当年赞同前三
      </span>
      <span>
        <i className="gold" />
        此刻
      </span>
    </div>
  );
}
