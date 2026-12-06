import { useState } from 'react';
import type { Timeline } from '../types';
import { PAPER } from '../lib/palette';

/**
 * 我的立场放在哪一年：选一个立场，一次列出它在每一年的占比。
 * 柱子越高，那一年持这种看法的回答越多；过了中间那条线就是过半。点某一年，长河跳到那一年。
 * 样本不足 10 条的年份画成浅色，不参与「最主流 / 最少」的比较。
 * 想法来自队友 Nagata 的改进版（原版要先写一段回答再手动选立场；这里去掉输入框，直接选立场）。
 */
interface Props {
  t: Timeline;
  year: number; // 长河上当前所在的年份
  onYear: (year: number) => void;
  onPick?: (stance: string | undefined) => void; // 选了哪个立场：话题页用它让上面的长河同步突出这一种立场
}

const ORDER = { pos: 0, neutral: 1, neg: 2 } as const;
const MIN = 10;
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function StanceYears({ t, year, onYear, onPick }: Props) {
  const [key, setKey] = useState<string | null>(null);
  const choose = (next: string | null) => {
    setKey(next);
    onPick?.(next ?? undefined);
  };
  const stances = [...t.stances].sort((a, b) => ORDER[a.tone] - ORDER[b.tone]);
  const picked = stances.find((s) => s.key === key);
  const rows = t.buckets.year
    .filter((b) => b.n > 0)
    .map((b) => {
      const mine = b.counts[key ?? ''] ?? 0;
      return { year: b.from, n: b.n, mine, share: mine / b.n, thin: b.n < MIN, lead: mine > 0 && Object.values(b.counts).every((v) => v <= mine) };
    });
  const solid = rows.filter((r) => !r.thin);
  const pool = solid.length ? solid : rows;
  const peak = pool.reduce((a, b) => (b.share > a.share ? b : a), pool[0]);
  const low = pool.reduce((a, b) => (b.share < a.share ? b : a), pool[0]);
  const leadYears = pool.filter((r) => r.lead).length;

  return (
    <section className={`sy${picked ? ' on' : ''}`} aria-label="我的立场放在哪一年">
      <div className="sy-ask">
        <div className="sy-head">
          <span className="sy-eyebrow">✦ 把自己放进时间里</span>
          <h2>你站哪一边？</h2>
          <p className="sy-tip">{picked ? '再点一次可以取消；换一个立场看看它的走向。' : '选一个最接近你的立场，看它在每一年是多数还是少数。'}</p>
        </div>
        <div className="sy-pick" role="radiogroup" aria-label="选一个立场">
          {stances.map((s) => (
            <button key={s.key} type="button" role="radio" aria-checked={key === s.key} className={key === s.key ? 'on' : ''} style={{ '--tone': PAPER[s.tone][1], '--tone-deep': PAPER[s.tone][0] } as React.CSSProperties} onClick={() => choose(key === s.key ? null : s.key)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {picked && rows.length > 0 && (
        <>
          <p className="sy-say" aria-live="polite">
            {rows.length === 1 ? (
              <>
                这道题只有 {rows[0].year} 年的回答，其中 <b>{pct(rows[0].share)}</b> 持「{picked.label}」。
              </>
            ) : peak.share === low.share ? (
              <>
                「{picked.label}」每年都占 <b>{pct(peak.share)}</b> 左右。
              </>
            ) : (
              <>
                「{picked.label}」在 <b>{peak.year} 年</b>最主流，占 <b>{pct(peak.share)}</b>；<b>{low.year} 年</b>最少，占 <b>{pct(low.share)}</b>。{pool.length} 个年份里，有 {leadYears} 年它是人数最多的看法。
              </>
            )}
          </p>
          <div className="sy-chart" style={{ '--tone': PAPER[picked.tone][1], '--tone-deep': PAPER[picked.tone][0] } as React.CSSProperties}>
            {rows.map((r) => (
              <button
                key={r.year}
                type="button"
                className={`${r.thin ? 'thin ' : ''}${r.year === year ? 'now ' : ''}${r === peak ? 'peak' : ''}`}
                title={`${r.year} 年：${r.n} 条回答里 ${r.mine} 条持这种看法${r.thin ? '（样本少）' : ''}`}
                aria-label={`${r.year} 年，${pct(r.share)}，${r.n} 条回答${r.thin ? '，样本少' : ''}`}
                onClick={() => onYear(r.year)}
              >
                <em>{pct(r.share)}</em>
                <span>
                  <i style={{ height: `${Math.max(2, r.share * 100)}%` }} />
                </span>
                <small>{String(r.year).slice(2)}</small>
              </button>
            ))}
          </div>
          <p className="sy-note">柱子越高，那一年持这种看法的回答越多；横线是一半。浅色的年份回答不足 {MIN} 条。点某一年，长河跳到那一年。</p>
        </>
      )}
    </section>
  );
}
