import { Link } from 'react-router-dom';
import type { SlicePick, YearSlice } from '../lib/pulse';
import { PAPER } from '../lib/palette';

const ORDER = { pos: 0, neutral: 1, neg: 2 } as const;

interface Props {
  slice: YearSlice;
  active: boolean; // 用户动过时间针；没动过时展示「代表时刻」
  featured: SlicePick[]; // 代表时刻：全部题目里最有代表性的几个年份
  onNow: () => void; // 回到默认状态
  playing: boolean;
  first: number;
  last: number;
  onYear: (year: number) => void;
  onPlay: () => void;
  onStop: () => void;
}

/**
 * 首页「时代切片」：银河下方，时间针停在哪一年，就展示那一年最有动静的几道题。
 * 还没动时间针时，展示「代表时刻」：全部题目里最有代表性的几个年份（见 lib/pulse.ts 的 buildFeatured）。
 * 每张卡片：这道题当年的立场构成（一条色带）、多数派和比上一个年份的涨落、当年的转折点、当年一句原话、当年最特有的词。
 * 换年份时卡片依次浮现，播放时像翻一本按年装订的相册。
 */
export function YearSliceView({ slice, active, featured, playing, first, last, onYear, onNow, onPlay, onStop }: Props) {
  const { year, present, turns } = slice;
  const showFeatured = !active && featured.length > 0;
  const picks = showFeatured ? featured : slice.picks;
  return (
    <section className="ys" aria-live="polite">
      <div className="ys-side">
        <span className="ys-eyebrow">{showFeatured ? '代表时刻' : active ? '时代切片' : '此刻'}</span>
        <div className="ys-year">
          <button type="button" onClick={() => onYear(showFeatured ? last : year - 1)} disabled={!showFeatured && year <= first} aria-label={showFeatured ? '回到最近一年' : '上一年'}>
            ‹
          </button>
          <span key={showFeatured ? 'now' : year} className={showFeatured ? 'now' : ''}>
            {showFeatured ? '此刻' : year}
          </span>
          <button type="button" onClick={() => (year >= last ? onNow() : onYear(year + 1))} disabled={showFeatured} aria-label={year >= last ? '回到此刻' : '下一年'}>
            ›
          </button>
        </div>
        <p className="ys-sum">
          {showFeatured
            ? `先看 ${picks.length} 道代表性的题，各取它最有代表性的一年。拖动金针或点 ‹，回到任意一年。`
            : `${present} 道题这一年有回答${turns ? `，${turns} 道出现了转折` : ''}。这里是最有动静的 ${picks.length} 道。`}
        </p>
        <button type="button" className={`ys-play${playing ? ' on' : ''}`} onClick={playing ? onStop : onPlay}>
          {playing ? '■ 停在这一年' : `▶ 从 ${first} 年播到此刻`}
        </button>
      </div>

      <ol className="ys-cards" key={showFeatured ? 'featured' : year}>
        {picks.map((pk, i) => {
          const { summary, row, mainStance } = pk;
          const ordered = [...summary.stances].sort((a, b) => ORDER[a.tone] - ORDER[b.tone]);
          const [deep, light] = PAPER[mainStance.tone];
          const pct = Math.round((row.shares[row.main] ?? 0) * 100);
          return (
            <li key={summary.id} className="ys-card" style={{ '--i': i, '--tone': light, '--tone-deep': deep } as React.CSSProperties}>
              <Link to={`/topic/${summary.id}?year=${pk.year ?? year}`} className="ys-link">
                <span className="ys-domain">
                  {pk.domain}
                  {pk.year && <b>{pk.year}</b>}
                </span>
                <h4>{summary.shortTitle ?? summary.title}</h4>
                <div className="ys-bar" aria-hidden="true">
                  {ordered.map((st) => (
                    <i key={st.key} style={{ flexGrow: row.shares[st.key] ?? 0, background: `linear-gradient(90deg, ${PAPER[st.tone][0]}, ${PAPER[st.tone][1]})` }} />
                  ))}
                </div>
                <p className="ys-main">
                  <b>{mainStance.label}</b> {pct}%
                  {row.delta && row.delta.points !== 0 && (
                    <em className={row.delta.points > 0 ? 'up' : 'down'}>
                      较 {row.delta.from} {row.delta.points > 0 ? '↑' : '↓'}
                      {Math.abs(row.delta.points)} 点
                    </em>
                  )}
                </p>
                {row.turning && (
                  <p className="ys-turn" title={row.turning.detail}>
                    <span aria-hidden="true">◆</span> {row.turning.title}
                  </p>
                )}
                {row.quote ? (
                  <q className="ys-quote">{row.quote.text}</q>
                ) : (
                  row.gist && <p className="ys-gist">答主观点：{row.gist.text}</p>
                )}
                <span className="ys-foot">
                  {row.term && <span className="ys-term">当年词 · {row.term}</span>}
                  <span className="ys-go">{row.n} 条回答 →</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
