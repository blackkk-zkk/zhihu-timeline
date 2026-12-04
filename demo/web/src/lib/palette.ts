/**
 * 配色：与 styles/tokens.css 保持一致（ECharts 画布读不到 CSS 变量，所以这里再写一份）
 * 立场按 tone 取色：正面蓝、负面橙、中间灰；同一 tone 下的多个理由用同色系的不同深浅
 */
import type { Stance, Verdict } from '../types';

export const C = {
  ink: '#16181d',
  ink2: '#5b6170',
  ink3: '#8a909c',
  line: '#e6e8ec',
  grid: '#eff1f4',
  brand: '#1772f6',
};

export const TONE = {
  pos: '#2a6fe8',
  neg: '#f0582a',
  neutral: '#97a1b3',
} as const;

/** 浅色纸面上的立场色：与长河「流光」同色系的 [深, 亮] 两色，用于渐变填充，让上下半页连成一体 */
export const PAPER: Record<'pos' | 'neutral' | 'neg', [string, string]> = {
  pos: ['#2a6fe8', '#8fc2ff'],
  neutral: ['#7c8699', '#cfd5df'],
  neg: ['#f0582a', '#ffae86'],
};

const FAMILY = {
  pos: ['#1772f6', '#38b2e8', '#5b4fe0', '#14a39a'], // 蓝、天蓝、靛、青
  neg: ['#f0662e', '#f2a93b', '#d8433b', '#a8641c'], // 橙、琥珀、红、褐
  neutral: ['#a3acba', '#7b8494', '#c9ced6'],
} as const;

export function stanceColor(stances: Stance[], key: string): string {
  const s = stances.find((x) => x.key === key);
  return s ? TONE[s.tone] : TONE.neutral;
}

/** 给每个理由分配颜色：同一立场下按出现顺序取色系里的下一个 */
export function reasonColors(stances: Stance[], reasons: { key: string; stance: string }[]): Record<string, string> {
  const used: Record<string, number> = {};
  const out: Record<string, string> = {};
  for (const r of reasons) {
    const tone = stances.find((s) => s.key === r.stance)?.tone ?? 'neutral';
    const i = used[tone] ?? 0;
    used[tone] = i + 1;
    out[r.key] = FAMILY[tone][i % FAMILY[tone].length];
  }
  return out;
}

export const VERDICT: Record<Verdict, { label: string; color: string; bg: string }> = {
  holds: { label: '仍成立', color: '#15803d', bg: '#e8f6ec' },
  changed: { label: '已变化', color: '#c2410c', bg: '#fdeee6' },
  disputed: { label: '有争议', color: '#6d4fd8', bg: '#efebfd' },
  uncertain: { label: '待核实', color: '#485971', bg: '#e9edf2' },
};
