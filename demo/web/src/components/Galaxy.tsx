import { useEffect, useMemo, useRef, useState } from 'react';
import type { Stance, TopicSummary } from '../types';
import type { YearSlice } from '../lib/pulse';
import { DOMAINS, GALAXY_START, SAMPLED, TIER_LABEL, bigNumber, yearOf, zhihuQuestionUrl, type GalaxyQuestion, FEATURED_QUESTIONS } from '../data/galaxy';

const FEATURED = new Set(FEATURED_QUESTIONS);

/**
 * 首页的大银河。
 * - 从左到右是时间：知乎 2011 年上线时的一团亮核，向右流到「此刻」
 * - 途中分出几支（话题领域），每一支再分出一缕缕具体问题；问题从它被提出的那一刻诞生（一颗星），往后一直流到此刻
 * - 一缕越粗，问题的回答越多；已经整理成时间轴的问题按立场着色（蓝灰橙与长河一致），
 *   星点流到哪一年，就按那一年的立场构成换颜色；没整理的问题是暗淡的星尘，不编任何颜色
 * - 画布画星尘与星云，SVG 叠在上面画坐标、标签和鼠标感应区
 * - 时代切片：金色时间针可以拖回过去。针右边的「未来」退成残影，当年最有动静的几道题在针上亮起心跳光环；
 *   银河下方是一条心电图，峰越高，这一年出现转折的问题越多
 */
type Tone = Stance['tone'];
const FLOW: Record<Tone, [string, string]> = {
  pos: ['#2a74ff', '#9ad1ff'],
  neutral: ['#7f89a0', '#dfe5ef'],
  neg: ['#ff5a2e', '#ffb18a'],
};
const STARLIGHT = ['#f6efe0', '#dfe7ff', '#bcd0ff', '#fff3df'];
const DUST = '#b4c2e0';
const ORDER = { pos: 0, neutral: 1, neg: 2 } as const;
const LANE_BEND = 2; // 一缕问题从所在的支慢慢分开，用几年
const BEAT = 1.15; // 心跳周期（秒）

export const NOW = Math.max(2026.9, yearOf(new Date().toISOString().slice(0, 10)));

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

export interface Thread {
  q: GalaxyQuestion;
  arm: number;
  t0: number;
  laneDy: number;
  width: number;
  summary?: TopicSummary;
  /** 已整理：每年各立场占比（按 pos / neutral / neg 排好） */
  mix?: Record<string, { tone: Tone; share: number }[]>;
}
interface Arm {
  key: string;
  label: string;
  y: number;
  split: number; // 从亮核分出来的时间
  first: number; // 这一支第一个问题诞生的时间
  phase: number;
  threads: Thread[];
}

function buildLayout(w: number, h: number, summaries: TopicSummary[]) {
  const narrow = w < 720;
  const padL = narrow ? 34 : 84; // 左边留出亮核的光晕
  const padR = narrow ? 18 : 190;
  const padT = 40;
  const padB = 44;
  const X = (t: number) => padL + ((t - GALAXY_START) / (NOW - GALAXY_START)) * (w - padL - padR);
  const hc = padT + (h - padT - padB) / 2;
  const span = h - padT - padB;
  const n = DOMAINS.length;
  const armGap = (span * 0.86) / (n - 1);
  const arms: Arm[] = DOMAINS.map((d, k) => {
    const starts = d.questions.map((q) => yearOf(q.created));
    const first = Math.min(...starts);
    return { key: d.key, label: d.label, y: padT + span * 0.07 + armGap * k, split: Math.max(GALAXY_START + 0.15, first - 1), first, phase: k * 1.3, threads: [] };
  });
  const threads: Thread[] = [];
  DOMAINS.forEach((d, k) => {
    const qs = [...d.questions].sort((a, b) => yearOf(a.created) - yearOf(b.created));
    const m = qs.length;
    const gap = Math.min(narrow ? 8 : 16, (armGap * 0.82) / Math.max(1, m - 1));
    qs.forEach((q, j) => {
      const summary = summaries.find((s) => s.questionId === q.id);
      // 粗细：回答数取对数；还没拿到全站回答数的已整理话题按中等粗细
      const width = q.answers ? 1.4 + 1.5 * Math.log10(Math.max(q.answers, 60) / 60) : 3.6;
      let mix: Thread['mix'];
      if (summary) {
        const order = [...summary.stances].sort((a, b) => ORDER[a.tone] - ORDER[b.tone]);
        mix = Object.fromEntries(
          summary.buckets
            .filter((b) => b.n > 0)
            .map((b) => [b.key, order.map((st) => ({ tone: st.tone, share: (b.counts[st.key] ?? 0) / b.n }))]),
        );
      }
      const th: Thread = { q, arm: k, t0: yearOf(q.created), laneDy: (j - (m - 1) / 2) * gap, width: narrow ? width * 0.75 : width, summary, mix };
      threads.push(th);
      arms[k].threads.push(th);
    });
  });
  // 一支从亮核分出后像扇面一样逐渐张开（先快后慢），并带一点起伏，到此刻正好落在自己的高度
  const fan = (k: number, t: number) => {
    const u = (t - arms[k].split) / (NOW - arms[k].split);
    return u <= 0 ? 0 : 1 - Math.pow(1 - Math.min(1, u), 2.4);
  };
  const wave = (k: number, t: number) => (narrow ? 3 : 7) * fan(k, t) * (1 - fan(k, t) * 0.6) * Math.sin(((t - GALAXY_START) / 6.5) * 2 * Math.PI + arms[k].phase);
  const yArm = (k: number, t: number) => hc + (arms[k].y - hc) * fan(k, t) + wave(k, t);
  // 同一支里的问题随时间慢慢分开，各自成一缕
  const yThread = (th: Thread, t: number) => yArm(th.arm, t) + th.laneDy * Math.max(0.25, fan(th.arm, t)) * smooth((t - th.t0) / LANE_BEND);
  const armWidth = (k: number, t: number) => 2.2 + arms[k].threads.reduce((s, th) => s + (t >= th.t0 ? th.width * 0.28 : 0), 0);
  return { w, h, narrow, padL, padR, padT, padB, X, hc, arms, threads, yArm, yThread, armWidth };
}
type Layout = ReturnType<typeof buildLayout>;

interface Particle {
  kind: 0 | 1 | 2; // 0 亮核，1 支，2 一缕问题
  ref: number;
  t: number;
  off: number;
  spd: number;
  size: number;
  alpha: number;
  rnd: number;
  rnd2: number;
  col: number;
  ph: number;
}

function buildParticles(L: Layout) {
  const r = rng(20111);
  const ps: Particle[] = [];
  const pxPerYear = (L.X(NOW) - L.X(GALAXY_START)) / (NOW - GALAXY_START);
  const density = L.narrow ? 0.5 : 1;
  // 点亮的问题多了，单缕星点要变稀，总量和帧率才不至于翻倍
  const litCount = L.threads.filter((th) => th.summary).length;
  const litDensity = litCount > 6 ? 0.05 : 0.09;
  // 亮核：知乎刚上线时的一团
  for (let i = 0; i < 200 * density; i++) {
    ps.push({ kind: 0, ref: 0, t: GALAXY_START + Math.abs(gauss(r)) * 0.55, off: gauss(r), spd: 0, size: 0.5 + r() * 1.3, alpha: 0.35 + r() * 0.6, rnd: r(), rnd2: r(), col: Math.floor(r() * STARLIGHT.length), ph: r() * 6.28 });
  }
  // 每一支：从亮核出发、沿支流到此刻的星尘
  L.arms.forEach((_, k) => {
    const count = Math.round(((NOW - GALAXY_START) * pxPerYear * 0.1 + 30) * density);
    for (let i = 0; i < count; i++) {
      ps.push({ kind: 1, ref: k, t: GALAXY_START + r() * (NOW - GALAXY_START), off: gauss(r) * 0.55, spd: 0.16 + r() * 0.22, size: 0.4 + r() * 1.1, alpha: 0.25 + r() * 0.5, rnd: r(), rnd2: r(), col: Math.floor(r() * STARLIGHT.length), ph: r() * 6.28 });
    }
  });
  // 每一缕问题：从它被提出的那一刻流到此刻，越粗星点越多
  L.threads.forEach((th, i) => {
    const len = (NOW - th.t0) * pxPerYear;
    const count = Math.round(len * th.width * (th.summary ? litDensity : 0.042) * density + 6);
    for (let j = 0; j < count; j++) {
      ps.push({ kind: 2, ref: i, t: th.t0 + r() * (NOW - th.t0), off: gauss(r) * 0.42, spd: 0.2 + r() * 0.25, size: (th.summary ? 0.6 : 0.45) + r() * (th.summary ? 1.4 : 1), alpha: th.summary ? 0.45 + r() * 0.5 : 0.22 + r() * 0.42, rnd: r(), rnd2: r(), col: 0, ph: r() * 6.28 });
    }
  });
  return ps;
}

/** 一颗星的贴图：白芯 + 彩色光晕 */
function sprite(color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.16, rgba(color, 1));
  gr.addColorStop(0.42, rgba(color, 0.28));
  gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return c;
}

/** 背景层：深空渐变、静止的远星、沿各支和各缕的星云、亮核。只在尺寸变化时重画 */
function buildBackground(L: Layout, dpr: number) {
  const c = document.createElement('canvas');
  c.width = Math.round(L.w * dpr);
  c.height = Math.round(L.h * dpr);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  const r = rng(7);
  // 大片暗星云，避免大面积死黑
  for (const [fx, fy, rad, col] of [
    [0.18, 0.5, 0.5, 'rgba(70, 90, 170, 0.10)'],
    [0.55, 0.3, 0.45, 'rgba(90, 70, 150, 0.06)'],
    [0.75, 0.7, 0.5, 'rgba(50, 90, 160, 0.07)'],
    [0.08, 0.5, 0.22, 'rgba(230, 190, 130, 0.07)'],
  ] as const) {
    const gr = g.createRadialGradient(L.w * fx, L.h * fy, 0, L.w * fx, L.h * fy, L.w * rad);
    gr.addColorStop(0, col);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, L.w, L.h);
  }
  // 远星
  for (let i = 0; i < (L.w * L.h) / 1400; i++) {
    g.fillStyle = r() < 0.7 ? `rgba(230, 226, 216, ${0.06 + r() * 0.32})` : `rgba(170, 195, 255, ${0.06 + r() * 0.3})`;
    g.beginPath();
    g.arc(r() * L.w, r() * L.h, 0.25 + r() * 0.75, 0, 6.29);
    g.fill();
  }
  const stroke = (pts: [number, number][], width: number, color: string, blur: number) => {
    g.save();
    g.filter = `blur(${blur}px)`;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    g.restore();
  };
  const samples = (from: number, f: (t: number) => number) => {
    const pts: [number, number][] = [];
    for (let t = from; t <= NOW + 0.001; t += 0.08) pts.push([L.X(t), f(t)]);
    return pts;
  };
  // 支：宽而淡的蓝色星云 + 一道细亮的芯
  L.arms.forEach((_, k) => {
    const pts = samples(GALAXY_START, (t) => L.yArm(k, t));
    stroke(pts, L.narrow ? 24 : 42, 'rgba(100, 130, 225, 0.07)', 22);
    stroke(pts, 4, 'rgba(215, 222, 255, 0.06)', 3);
  });
  // 一缕问题：已整理的按主要立场着色，没整理的是淡淡的灰蓝
  L.threads.forEach((th) => {
    const pts = samples(th.t0, (t) => L.yThread(th, t));
    if (th.mix) {
      const years = Object.values(th.mix);
      const avg = (tone: Tone) => years.reduce((s, m) => s + (m.find((x) => x.tone === tone)?.share ?? 0), 0) / years.length;
      const main = (['pos', 'neutral', 'neg'] as Tone[]).sort((a, b) => avg(b) - avg(a))[0];
      stroke(pts, th.width * 4, rgba(FLOW[main][0], 0.16), 9);
      stroke(pts, th.width * 1.2, rgba(FLOW[main][1], 0.12), 2);
    } else {
      stroke(pts, th.width * 3, 'rgba(170, 186, 224, 0.05)', 6);
      stroke(pts, Math.max(0.8, th.width * 0.45), 'rgba(205, 216, 245, 0.16)', 1);
    }
  });
  // 亮核：拉长的一团暖白
  const cx = L.X(GALAXY_START + 0.35);
  g.save();
  g.translate(cx, L.hc);
  g.scale(L.narrow ? 1.5 : 1.9, 1);
  const core = g.createRadialGradient(0, 0, 0, 0, 0, L.narrow ? 30 : 56);
  core.addColorStop(0, 'rgba(255, 246, 228, 0.55)');
  core.addColorStop(0.35, 'rgba(240, 214, 170, 0.18)');
  core.addColorStop(1, 'rgba(160, 150, 230, 0)');
  g.fillStyle = core;
  g.beginPath();
  g.arc(0, 0, L.narrow ? 30 : 56, 0, 6.29);
  g.fill();
  g.restore();
  return c;
}

export type GalaxyFocus = { thread?: string; arm?: string; match?: Set<string> };

interface Props {
  summaries: TopicSummary[];
  query: string;
  pinned: string | null; // 被点住的问题 id
  onPin: (id: string | null) => void;
  onOpenTopic: (topicId: string, at: { x: number; y: number }) => void;
  slices: YearSlice[];
  year: number; // 时间针所在的年份
  active: boolean; // 用户动过时间针（或在播放）；没动过时针停在「此刻」，银河照常显示
  onYear: (year: number) => void;
}

export function Galaxy({ summaries, query, pinned, onPin, onOpenTopic, slices, year, active, onYear }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(1200);
  const h = w < 720 ? 400 : Math.round(Math.max(520, Math.min(640, w * 0.42)));
  const ecgH = w < 720 ? 56 : 74; // 银河下方的脉搏线
  const L = useMemo(() => buildLayout(w, h, summaries), [w, h, summaries]);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [hoverArm, setHoverArm] = useState<number | null>(null);

  const match = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    return new Set(L.threads.filter((th) => words.some((wd) => th.q.title.toLowerCase().includes(wd) || th.summary?.shortTitle?.toLowerCase().includes(wd))).map((th) => th.q.id));
  }, [query, L]);

  // 给动画循环读的焦点（用 ref，避免每次悬停都重建循环）
  const focus = useRef<{ thread: string | null; arm: number | null; match: Set<string> | null }>({ thread: null, arm: null, match: null });
  focus.current = { thread: hover?.id ?? pinned, arm: hoverArm, match };

  // 时间针：拖动时跟手（连续），松手后停在那一年的正中
  const [dragT, setDragT] = useState<number | null>(null);
  const first = slices.find((sl) => sl.present > 0)?.year ?? GALAXY_START;
  const last = slices.at(-1)?.year ?? Math.floor(NOW);
  const needleT = dragT ?? (active ? year + 0.5 : NOW);
  const slice = slices.find((sl) => sl.year === year);
  const sliceRef = useRef<{ t: number; active: boolean; picks: Map<string, Tone> }>({ t: NOW, active: false, picks: new Map() });
  sliceRef.current = {
    t: needleT,
    active: active || dragT !== null,
    picks: new Map(active || dragT !== null ? (slice?.picks ?? []).map((pk) => [pk.summary.questionId ?? '', pk.mainStance.tone]) : []),
  };

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setW(Math.round(e.contentRect.width)));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cv = canvas.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(L.w * dpr);
    cv.height = Math.round(L.h * dpr);
    const g = cv.getContext('2d')!;
    const bg = buildBackground(L, dpr);
    const ps = buildParticles(L);
    const stars = STARLIGHT.map(sprite);
    const dust = sprite(DUST);
    const tones = Object.fromEntries((Object.keys(FLOW) as Tone[]).map((tn) => [tn, [sprite(FLOW[tn][0]), sprite(FLOW[tn][1])]])) as Record<Tone, HTMLCanvasElement[]>;
    // 各条路径当前的亮度倍数，悬停 / 搜索时平滑过渡
    const armMul = new Float32Array(L.arms.length).fill(1);
    const thMul = new Float32Array(L.threads.length).fill(1);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(cv);
    const t0 = performance.now();
    let last = t0;
    let raf = 0;
    let cutT = NOW; // 画面上「过去 / 未来」的分界，平滑地追着时间针走

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible || document.hidden) return;
      const reveal = reduced ? 1 : 1 - Math.pow(1 - Math.min(1, (now - t0) / 3400), 3);
      const revealT = GALAXY_START + (NOW - GALAXY_START) * reveal;
      const f = focus.current;
      const sl = sliceRef.current;
      const k = 1 - Math.pow(0.002, dt);
      cutT += ((sl.active ? Math.min(NOW, sl.t + 0.5) : NOW) - cutT) * (1 - Math.pow(0.0005, dt));
      L.threads.forEach((th, i) => {
        let target = 1;
        const hot = th.summary ? 1.9 : 2.8; // 暗星本身很淡，被选中时要多提亮一些
        if (f.thread) target = th.q.id === f.thread ? hot : 0.22;
        else if (f.arm !== null) target = th.arm === f.arm ? 1.5 : 0.25;
        else if (f.match) target = f.match.has(th.q.id) ? hot : 0.15;
        else if (sl.picks.size) target = sl.picks.has(th.q.id) ? 1.8 : 0.5;
        else if (!sl.active) target = FEATURED.has(th.q.id) ? 1.45 : 0.8; // 默认状态：代表性问题的那几缕更亮
        thMul[i] += (target - thMul[i]) * k;
      });
      L.arms.forEach((_, a) => {
        let target = 1;
        if (f.thread) target = 0.35;
        else if (f.arm !== null) target = a === f.arm ? 1.3 : 0.3;
        else if (f.match) target = 0.35;
        armMul[a] += (target - armMul[a]) * k;
      });

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.clearRect(0, 0, L.w, L.h);
      g.save();
      g.beginPath();
      g.rect(0, 0, L.X(revealT) + 30, L.h);
      g.clip();
      const dim = f.thread || f.arm !== null || f.match ? 0.55 : 1;
      const cutX = L.X(cutT);
      for (const [x0, x1, alpha] of [[0, cutX, dim], [cutX, L.w, dim * 0.22]] as const) {
        if (x1 <= x0) continue; // 过去照常，未来只剩残影
        g.save();
        g.beginPath();
        g.rect(x0, 0, x1 - x0, L.h);
        g.clip();
        g.globalAlpha = alpha;
        g.drawImage(bg, 0, 0, L.w, L.h);
        g.restore();
      }
      g.restore();

      g.globalCompositeOperation = 'lighter';
      const time = now / 1000;
      for (const p of ps) {
        if (!reduced) p.t += p.spd * dt;
        let x: number;
        let y: number;
        let a = p.alpha;
        let img: HTMLCanvasElement;
        if (p.kind === 0) {
          // 亮核：越靠近 2011 越蓬松
          x = L.X(p.t) + (p.rnd - 0.5) * 10;
          y = L.hc + p.off * (L.narrow ? 8 : 14) * (1 + Math.exp(-(p.t - GALAXY_START) * 2.5));
          img = stars[p.col];
        } else if (p.kind === 1) {
          if (p.t > NOW) p.t = GALAXY_START + p.rnd * 0.4;
          x = L.X(p.t);
          y = L.yArm(p.ref, p.t) + p.off * L.armWidth(p.ref, p.t) * 1.6;
          a *= armMul[p.ref] * Math.min(1, (NOW - p.t) / 0.35) * (1 - 0.62 * smooth((p.t - L.arms[p.ref].first) / 1.5));
          img = stars[p.col];
        } else {
          const th = L.threads[p.ref];
          if (p.t > NOW) p.t = th.t0 + p.rnd * 0.15;
          x = L.X(p.t);
          y = L.yThread(th, p.t) + p.off * th.width * 1.1;
          a *= thMul[p.ref] * Math.min(1, (p.t - th.t0) / 0.25 + 0.15) * Math.min(1, (NOW - p.t) / 0.3);
          if (th.mix) {
            const m = th.mix[String(Math.floor(p.t))];
            if (m) {
              let acc = 0;
              let tone: Tone = m[m.length - 1].tone;
              for (const s of m) {
                acc += s.share;
                if (p.rnd <= acc) {
                  tone = s.tone;
                  break;
                }
              }
              img = tones[tone][p.rnd2 < 0.65 ? 1 : 0];
            } else img = stars[1];
          } else img = dust;
        }
        if (p.t > revealT) continue;
        if (p.t > cutT) a *= 0.1 + 0.9 * Math.exp(-(p.t - cutT) * 5);
        a *= 0.78 + 0.22 * Math.sin(time * 1.7 + p.ph);
        if (a <= 0.01) continue;
        const s = p.size * 3.2;
        g.globalAlpha = Math.min(1, a);
        g.drawImage(img, x - s, y - s, s * 2, s * 2);
      }
      // 心跳光环：当年入选的几道题在时间针上一起跳（扑通、扑通）
      if (sl.picks.size && reveal >= 1) {
        const at = Math.min(NOW - 0.05, Math.max(GALAXY_START, sl.t));
        const x = L.X(at);
        L.threads.forEach((th, i) => {
          const tone = sl.picks.get(th.q.id);
          if (!tone || at < th.t0) return;
          const y = L.yThread(th, at);
          const lag = (i % 5) * 0.035; // 几道题不完全同步，像一群人的心跳
          for (const off of [0, 0.22]) {
            const age = (((time - lag - off) % BEAT) + BEAT) % BEAT;
            if (age > 0.95) continue;
            const u = age / 0.95;
            g.globalAlpha = 0.75 * (1 - u) * (off ? 0.7 : 1);
            g.strokeStyle = FLOW[tone][1];
            g.lineWidth = 1.6 * (1 - u) + 0.4;
            g.beginPath();
            g.arc(x, y, 4 + 30 * (1 - Math.pow(1 - u, 3)), 0, 6.29);
            g.stroke();
          }
          const core = 7 + 3 * Math.exp(-((((time - lag) % BEAT) + BEAT) % BEAT) * 7);
          g.globalAlpha = 0.95;
          g.drawImage(tones[tone][1], x - core, y - core, core * 2, core * 2);
        });
      }
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [L]);

  const threadPath = (th: Thread) => {
    let d = '';
    for (let t = th.t0; t <= NOW + 0.001; t += 0.2) d += `${d ? 'L' : 'M'}${L.X(t).toFixed(1)} ${L.yThread(th, t).toFixed(1)}`;
    return d + `L${L.X(NOW).toFixed(1)} ${L.yThread(th, NOW).toFixed(1)}`;
  };
  const shown = L.threads.find((th) => th.q.id === (hover?.id ?? pinned));
  // 末端的名字：默认只标代表性问题（FEATURED_QUESTIONS），再加上正在看的那道；同一竖线上挤不下时上下至少隔 14 像素
  const labeled = new Set<string>();
  {
    const placed: number[] = [];
    const rank = (th: Thread) => (shown?.q.id === th.q.id || match?.has(th.q.id) ? 0 : FEATURED.has(th.q.id) ? 1 : 9);
    for (const th of L.threads.filter((t) => t.summary && rank(t) < 9).sort((a, b) => rank(a) - rank(b))) {
      const y = L.yThread(th, NOW);
      if (placed.every((p) => Math.abs(p - y) >= 14)) {
        placed.push(y);
        labeled.add(th.q.id);
      }
    }
  }
  const tipAt = hover ?? (shown ? { x: L.X(Math.max(shown.t0, NOW - 3)), y: L.yThread(shown, NOW) } : null);
  const years: number[] = [];
  for (let y = GALAXY_START; y <= Math.floor(NOW); y++) years.push(y);
  const step = L.narrow ? 5 : 2;

  // ── 时间针与脉搏线 ──
  const sliceOn = active || dragT !== null;
  const shownYear = dragT !== null ? Math.floor(dragT) : year;
  const nx = L.X(Math.min(NOW, needleT));
  const invX = (x: number) => GALAXY_START + ((x - L.padL) / (L.w - L.padL - L.padR)) * (NOW - GALAXY_START);
  const tAt = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return Math.min(Math.min(NOW - 0.02, last + 0.98), Math.max(first + 0.02, invX(e.clientX - r.left)));
  };
  const scrub = {
    onPointerDown: (e: React.PointerEvent<SVGElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const t = tAt(e);
      setDragT(t);
      onYear(Math.floor(t));
    },
    onPointerMove: (e: React.PointerEvent<SVGElement>) => {
      if (dragT === null) return;
      const t = tAt(e);
      setDragT(t);
      if (Math.floor(t) !== year) onYear(Math.floor(t));
    },
    onPointerUp: () => setDragT(null),
    onPointerCancel: () => setDragT(null),
  };
  const yearPx = (L.X(NOW) - L.X(GALAXY_START)) / (NOW - GALAXY_START);
  const sx = Math.min(1, yearPx / 40);
  const base = L.h + ecgH * 0.64;
  const amp = ecgH * 0.56;
  const spike = (sl: YearSlice) => {
    const c = L.X(sl.year + 0.5);
    const A = 3 + amp * Math.pow(sl.beat, 1.6); // 拉开峰高差距，一眼看出哪几年转折多
    const X = (dx: number) => (c + dx * sx).toFixed(1);
    return `L${X(-15)} ${base} Q${X(-11.5)} ${base - 3} ${X(-8)} ${base} L${X(-4)} ${base + 3} L${X(-1)} ${(base - A).toFixed(1)} L${X(3)} ${(base + A * 0.3).toFixed(1)} L${X(6)} ${base} Q${X(11)} ${base - 4} ${X(16)} ${base}`;
  };
  const ecg = `M${L.X(GALAXY_START)} ${base}${slices.filter((sl) => sl.present).map(spike).join('')}L${L.X(NOW)} ${base}`;
  const litSlice = slices.find((sl) => sl.year === shownYear && sl.present);
  // 入选题的名字写在时间针旁边，上下至少隔 15 像素
  const pickLabels: { id: string; text: string; y: number }[] = [];
  if (sliceOn && slice) {
    const at = Math.min(NOW - 0.05, needleT);
    const rows = slice.picks
      .map((pk) => ({ pk, th: L.threads.find((th) => th.q.id === pk.summary.questionId) }))
      .filter((x) => x.th && at >= x.th.t0)
      .map(({ pk, th }) => ({ id: pk.summary.id, text: pk.summary.shortTitle ?? pk.summary.title, y: L.yThread(th!, at) + 4 }))
      .sort((a, b) => a.y - b.y);
    for (const r of rows) pickLabels.push({ ...r, y: Math.max(r.y, (pickLabels.at(-1)?.y ?? -99) + 15) });
  }
  const labelLeft = nx > L.X(NOW) - 150;

  return (
    <div className={`galaxy${shown ? ' focused' : ''}${sliceOn ? ' sliced' : ''}`} ref={box} style={{ height: h + ecgH }}>
      <canvas ref={canvas} style={{ width: L.w, height: L.h }} aria-hidden="true" />
      <svg className="galaxy-svg" width={L.w} height={L.h + ecgH} role="img" aria-label={`知乎问题银河：${DOMAINS.length} 个领域、${L.threads.length} 个问题，从 2011 年流到此刻`}>
        {/* 时间轴 */}
        <g className="gx-axis">
          <line x1={L.X(GALAXY_START)} x2={L.X(NOW)} y1={L.h - L.padB + 14} y2={L.h - L.padB + 14} />
          {years.map((y) => (
            <g key={y}>
              <line x1={L.X(y)} x2={L.X(y)} y1={L.h - L.padB + 10} y2={L.h - L.padB + 14} />
              {(y - GALAXY_START) % step === 0 && NOW - y > 0.8 && (
                <text x={L.X(y)} y={L.h - L.padB + 30} style={y === GALAXY_START ? { textAnchor: 'start' } : undefined}>
                  {y}
                </text>
              )}
            </g>
          ))}
        </g>
        {/* 此刻 */}
        <g className="gx-now">
          <line x1={L.X(NOW)} x2={L.X(NOW)} y1={L.padT - 18} y2={L.h - L.padB + 14} />
          {sliceOn && (
            <text x={L.X(NOW)} y={L.padT - 24}>
              此刻
            </text>
          )}
        </g>
        {/* 领域名：写在每一支的末端 */}
        {!L.narrow &&
          L.arms.map((arm, k) => (
            <g
              key={arm.key}
              className={`gx-arm${hoverArm === k ? ' on' : ''}`}
              onPointerEnter={() => setHoverArm(k)}
              onPointerLeave={() => setHoverArm(null)}
            >
              <rect x={L.X(NOW) + 8} y={arm.y - 22} width={L.padR - 12} height={44} fill="transparent" />
              <text x={L.X(NOW) + 18} y={arm.y + 1} className="gx-arm-label">
                {arm.label}
              </text>
              <text x={L.X(NOW) + 18} y={arm.y + 18} className="gx-arm-n">
                {arm.threads.length} 个问题 · {arm.threads.filter((th) => th.summary).length} 个已整理
              </text>
            </g>
          ))}
        {/* 每个问题诞生处的一颗星；已整理的末端标名字 */}
        {L.threads.map((th) => {
          const x0 = L.X(th.t0);
          const y0 = L.yThread(th, th.t0);
          const lit = !!th.summary;
          const on = shown?.q.id === th.q.id || (match?.has(th.q.id) ?? false);
          return (
            <g key={th.q.id} className={`gx-q${lit ? ' lit' : ''}${th.q.tier ? ' tier' : ''}${on ? ' on' : ''}`}>
              {on && <path d={threadPath(th)} className="gx-trace" />}
              <circle cx={x0} cy={y0} r={lit ? 3.4 : th.q.tier ? 2.6 : 1.8} className="gx-birth" />
              {th.q.tier && <circle cx={x0} cy={y0} r={5.5} className="gx-ring" />}
              {lit && labeled.has(th.q.id) && (
                <text x={L.X(NOW) - 10} y={L.yThread(th, NOW) - 8} className="gx-lit-label">
                  {th.summary!.shortTitle ?? th.summary!.title} ✦
                </text>
              )}
              <path
                d={threadPath(th)}
                className="gx-hit"
                style={{ strokeWidth: Math.max(10, th.width * 3) }}
                onPointerMove={(e) => {
                  const r = box.current!.getBoundingClientRect();
                  setHover({ id: th.q.id, x: e.clientX - r.left, y: e.clientY - r.top });
                }}
                onPointerLeave={() => setHover(null)}
                onClick={(e) => {
                  const r = box.current!.getBoundingClientRect();
                  if (th.summary) onOpenTopic(th.summary.id, { x: e.clientX - r.left, y: e.clientY - r.top });
                  else onPin(pinned === th.q.id ? null : th.q.id);
                }}
              >
                <title>{th.q.title}</title>
              </path>
            </g>
          );
        })}

        {/* 脉搏线：每年一次心跳，峰越高这一年出现转折的问题越多 */}
        <g className="gx-ecg">
          {!L.narrow && (
            <g className="gx-ecg-caption">
              <text x={L.X(NOW) + 18} y={base - 10} className="gx-arm-label">
                时代脉搏
              </text>
              <text x={L.X(NOW) + 18} y={base + 8} className="gx-arm-n">
                峰越高，转折越多
              </text>
            </g>
          )}
          <path d={ecg} className="gx-ecg-line" />
          <path d={ecg} className="gx-ecg-scan" pathLength={1000} />
          {sliceOn && litSlice && <path d={`M${L.X(litSlice.year + 0.5) - 15 * sx} ${base}${spike(litSlice)}`} className="gx-ecg-hot" />}
        </g>
        <rect className="gx-scrub" x={L.X(GALAXY_START)} y={L.h - L.padB + 4} width={L.X(NOW) - L.X(GALAXY_START)} height={L.padB - 4 + ecgH} {...scrub} />

        {/* 拖动时背后浮起一个很淡的大年份 */}
        {sliceOn && (
          <text key={shownYear} className="gx-ghost-year" x={nx} y={L.h * 0.62}>
            {shownYear}
          </text>
        )}
        {/* 时间针 */}
        <g className={`gx-needle${sliceOn ? ' on' : ''}${dragT !== null ? ' dragging' : ''}`}>
          {sliceOn && <rect className="gx-year-band" x={L.X(shownYear)} y={L.padT - 18} width={yearPx} height={L.h - L.padT + 4 + ecgH} />}
          <line x1={nx} x2={nx} y1={L.padT - 18} y2={L.h + ecgH - 4} className="gx-needle-line" />
          <rect className="gx-needle-hit" x={nx - 10} y={L.padT - 30} width={20} height={L.h - L.padT + 26} {...scrub} />
          <g
            className="gx-needle-head"
            transform={`translate(${nx}, ${L.padT - 26})`}
            tabIndex={0}
            role="slider"
            aria-label="时间针：拖动回到某一年"
            aria-valuemin={first}
            aria-valuemax={last}
            aria-valuenow={shownYear}
            onKeyDown={(e) => {
              const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
              if (!d) return;
              e.preventDefault();
              onYear(Math.min(last, Math.max(first, (active ? year : last) + d)));
            }}
            {...scrub}
          >
            <rect x={-31} y={-13} width={62} height={26} rx={13} />
            <text y={5}>{sliceOn ? shownYear : '此刻'}</text>
          </g>
          {!sliceOn && (
            <text className="gx-needle-hint" x={nx - 42} y={L.padT - 21}>
              ← 拖动金针，回到过去
            </text>
          )}
        </g>
        {pickLabels.map((lb) => (
          <text key={lb.id} x={labelLeft ? nx - 16 : nx + 16} y={lb.y} className={`gx-pick-label${labelLeft ? ' left' : ''}`}>
            {lb.text}
          </text>
        ))}
      </svg>

      {shown && tipAt && <GalaxyTip th={shown} x={tipAt.x} y={tipAt.y} w={L.w} h={L.h} pinned={!hover && pinned === shown.q.id} label={L.arms[shown.arm].label} onClose={() => onPin(null)} />}
    </div>
  );
}

function GalaxyTip({ th, x, y, w, h, pinned, label, onClose }: { th: Thread; x: number; y: number; w: number; h: number; pinned: boolean; label: string; onClose: () => void }) {
  const q = th.q;
  const s = th.summary;
  const left = Math.min(Math.max(x + 16, 8), w - 316);
  const below = y < h * 0.55;
  return (
    <div className={`gx-tip${pinned ? ' pinned' : ''}`} style={{ left, ...(below ? { top: y + 18 } : { bottom: h - y + 18 }) }}>
      <span className="gx-tip-meta">
        {label} · {s ? `已整理 · 选了 ${s.total} 条回答做成时间线（${s.span.join('–')}）` : `${q.created.slice(0, 4)} 年 ${Number(q.created.slice(5, 7))} 月提出`}
      </span>
      <b>{q.title}</b>
      {q.answers !== undefined && (
        <span className="gx-tip-stats">
          {q.answers !== undefined && <span>{bigNumber(q.answers)} 回答</span>}
          {q.views !== undefined && <span>{bigNumber(q.views)} 浏览</span>}
          {q.followers !== undefined && <span>{bigNumber(q.followers)} 关注</span>}
        </span>
      )}
      {q.tier && <span className="gx-tip-tier">重点候选 · {TIER_LABEL[q.tier]}</span>}
      {!s && SAMPLED[q.id] && (
        <span className="gx-tip-sample">
          已收录 {SAMPLED[q.id].n} 条回答样本（{SAMPLED[q.id].from === SAMPLED[q.id].to ? SAMPLED[q.id].from : `${SAMPLED[q.id].from}–${SAMPLED[q.id].to}`}）
        </span>
      )}
      {s ? (
        <>
          <span className="gx-tip-head">{s.headline}</span>
          {s.highlight && (
            <span className="gx-tip-quote">
              <q>{s.highlight.text}</q>
              <em>{s.highlight.year}</em>
            </span>
          )}
          <span className="gx-tip-go">点击进入长河 →</span>
        </>
      ) : (
        <span className="gx-tip-todo">
          还没整理成时间线
          {pinned ? (
            <>
              {' · '}
              <a href={zhihuQuestionUrl(q.id)} target="_blank" rel="noreferrer">
                在知乎打开原题 ↗
              </a>
              <button type="button" onClick={onClose} aria-label="关闭">
                ×
              </button>
            </>
          ) : (
            ' · 点一下看原题链接'
          )}
        </span>
      )}
    </div>
  );
}
