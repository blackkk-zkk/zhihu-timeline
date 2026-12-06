import { forwardRef, useState } from 'react';
import type { OtherAnswer, Timeline } from '../types';
import { api } from '../api';
import { PAPER } from '../lib/palette';
import { pct, shares, voteText, yearText } from '../lib/stats';
import { QuoteCard } from './QuoteCard';
import { answerLines } from '../lib/text';

interface Props {
  t: Timeline;
  year: number;
  answerId?: string;
  onPrev?: () => void;
  onNext?: () => void;
  onPick?: (id: string) => void;
}

const ORDER = { pos: 0, neutral: 1, neg: 2 } as const;
const grad = (tone: 'pos' | 'neg' | 'neutral') => `linear-gradient(180deg, ${PAPER[tone][1]}, ${PAPER[tone][0]})`;

/**
 * 「这一年」年鉴页：时间轴下方的阅读面板。
 * 背景是淡淡的大号年份；上面是这一年的立场构成（一条色带）和观点线索，
 * 中间是当年金句（大号引文 + 答主观点），下面是当年高赞回答，赞同数画成长短条。
 */
export const YearReading = forwardRef<HTMLElement, Props>(function YearReading({ t, year, answerId, onPrev, onNext, onPick }, ref) {
  const b = t.buckets.year.find((x) => x.from === year);
  if (!b) return null;
  const s = b.status === 'ok' ? shares(b, t.stances) : null;
  const golds = (t.goldQuotes ?? []).filter((g) => g.year === year);
  const list = Object.values(t.answers).filter((a) => a.year === year);
  const topVoted = list
    .filter((a) => typeof a.voteup === 'number' && a.voteup > 0)
    .sort((p, q) => q.voteup! - p.voteup!)
    .slice(0, 5);
  const maxVote = topVoted[0]?.voteup ?? 1;
  const picked = answerId ? t.answers[answerId] : undefined;
  const showPicked = picked && picked.year === year && !golds.some((g) => g.answerId === picked.id) && !topVoted.some((a) => a.id === picked.id);
  const tps = t.turningPoints.filter((p) => p.year === year);
  const lead = golds[0];
  const leadAnswer = lead && t.answers[lead.answerId];
  const leadGist = leadAnswer && answerLines(leadAnswer).gist;
  const stanceOf = (key?: string) => t.stances.find((x) => x.key === key);
  const ordered = [...t.stances].sort((p, q) => ORDER[p.tone] - ORDER[q.tone]); // 与下方图表同序：正面、中间、负面

  return (
    <section className="almanac" ref={ref} aria-live="polite">
      <span className="alm-watermark" aria-hidden="true">
        {year}
      </span>

      <header className="alm-head">
        <div className="alm-year">
          <button type="button" className="alm-step" onClick={onPrev} disabled={!onPrev} aria-label="上一年">
            ‹
          </button>
          <span>{year}</span>
          <button type="button" className="alm-step" onClick={onNext} disabled={!onNext} aria-label="下一年">
            ›
          </button>
        </div>
        <div className="alm-meta">
          <span className="eyebrow">这一年</span>
          <span>
            收录 {b.n} 条回答
            {!!b.estimated && <> · {b.estimated} 条年份推算</>}
            {b.status === 'thin' && <> · 少于 {t.sample.minPerBucket} 条，只列条数</>}
          </span>
        </div>
      </header>

      <div className="alm-mix">
        {s && (
          <div className="alm-ribbon" role="img" aria-label={ordered.map((st) => `${st.label} ${pct(s[st.key])}`).join('，')}>
            {ordered.map((st) => (s[st.key] > 0 ? <span key={st.key} style={{ flexGrow: s[st.key], background: grad(st.tone) }} /> : null))}
          </div>
        )}
        <div className="alm-mix-labels">
          {ordered.map((st) => (
            <span key={st.key}>
              <i style={{ background: grad(st.tone) }} />
              {st.label}
              <b style={{ color: PAPER[st.tone][0] }}>{s ? pct(s[st.key]) : `${b.counts[st.key] ?? 0} 条`}</b>
            </span>
          ))}
        </div>
      </div>

      {tps.map((p) => (
        <p key={p.title} className="alm-tp">
          <span className="alm-tp-mark">◆ 观点线索</span>
          <b>{p.title}</b>
          {p.detail && <span className="alm-tp-detail">{p.detail}</span>}
        </p>
      ))}

      {lead && leadAnswer ? (
        <figure className="alm-quote">
          <blockquote>{lead.text}</blockquote>
          {leadGist && <p className="alm-gist">答主观点：{leadGist}</p>}
          <figcaption>
            <span>
              {lead.rankInYear && lead.rankInYear <= 3 && (lead.voteup ?? 0) >= 10 ? `本年已知赞同数第 ${lead.rankInYear} · ` : ''}
              {voteText(lead.voteup)}
            </span>
            {lead.note && <span className="gold-note">{lead.note}</span>}
            {leadAnswer.url && (
              <a href={leadAnswer.url} target="_blank" rel="noreferrer">
                读原回答 ↗
              </a>
            )}
          </figcaption>
        </figure>
      ) : (
        <p className="empty-note">这一年还没有选出金句。</p>
      )}

      {golds.length > 1 && (
        <ul className="alm-more">
          {golds.slice(1).map((g) => {
            const a = t.answers[g.answerId];
            const gist = a && answerLines(a).gist;
            return (
              <li key={`${g.answerId}:${g.text.slice(0, 8)}`}>
                <q>{g.text}</q>
                {gist && <span className="alm-more-gist">答主观点：{gist}</span>}
                <a href={a?.url} target="_blank" rel="noreferrer">
                  {voteText(g.voteup) || '原回答'} ↗
                </a>
              </li>
            );
          })}
        </ul>
      )}

      {showPicked && (
        <>
          <h4 className="alm-sub">你点选的回答</h4>
          <QuoteCard a={picked!} stances={t.stances} />
        </>
      )}

      {topVoted.length > 0 && (
        <>
          <h4 className="alm-sub">本年样本里赞同最多的回答</h4>
          <ol className="alm-top">
            {topVoted.map((a) => {
              const st = stanceOf(a.stance);
              const { gist, excerpt } = answerLines(a);
              const tone = st?.tone ?? 'neutral';
              return (
                <li key={a.id} className={a.id === answerId ? 'on' : ''}>
                  <div className="alm-vote">
                    <span className="alm-bar">
                      <i style={{ width: `${Math.max(3, (a.voteup! / maxVote) * 100)}%`, background: grad(tone) }} />
                    </span>
                    <b>{voteText(a.voteup)}</b>
                  </div>
                  <div className="alm-body">
                    <p className="alm-line">
                      {st && (
                        <span className="alm-stance" style={{ color: PAPER[tone][0] }}>
                          {st.label}
                        </span>
                      )}
                      {gist ?? excerpt}
                    </p>
                    {gist && <p className="alm-excerpt">{excerpt}</p>}
                    <span className="alm-actions">
                      <span className="muted">{yearText(a)}</span>
                      {onPick && (
                        <button type="button" className="text-link" onClick={() => onPick(a.id)}>
                          在长河上定位 ↑
                        </button>
                      )}
                      {a.url && (
                        <a href={a.url} target="_blank" rel="noreferrer">
                          读原回答 ↗
                        </a>
                      )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}

      {list.length > topVoted.length && (
        <details className="all-answers">
          <summary>这一年收录的全部 {list.length} 条回答</summary>
          <div className="quotes grid2">
            {list.map((a) => (
              <QuoteCard key={a.id} a={a} stances={t.stances} compact />
            ))}
          </div>
        </details>
      )}

      <OtherAnswers key={`${t.topic.id}/${year}`} timeline={t} year={year} />
    </section>
  );
});

/** 同年其他回答：没标立场，只列短摘句和出处；赞同多的在前 */
function OtherAnswers({ timeline, year }: { timeline: Timeline; year: number }) {
  const [loaded, setLoaded] = useState<OtherAnswer[]>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [limit, setLimit] = useState(20);
  const embedded = timeline.others?.filter((answer) => answer.year === year);
  const list = embedded ?? loaded ?? [];
  const count = embedded?.length ?? timeline.otherAnswerCounts?.[year] ?? 0;
  if (!count) return null;

  async function load() {
    if (embedded || loaded || loading || !api.getOtherAnswers) return;
    setLoading(true);
    setError(false);
    try {
      setLoaded(await api.getOtherAnswers(timeline.topic.id, year));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  const sorted = [...list].sort((p, q) => (q.voteup ?? -1) - (p.voteup ?? -1) || (p.date ?? '').localeCompare(q.date ?? ''));
  return (
    <details className="all-answers" onToggle={(event) => { if (event.currentTarget.open) void load(); }}>
      <summary>同年的其他 {count} 条回答</summary>
      {loading && <p role="status">正在读取回答…</p>}
      {error && (
        <p role="alert">
          回答读取失败。 <button type="button" className="text-link" onClick={() => void load()}>重试</button>
        </p>
      )}
      <ol className="other-answers">
        {sorted.slice(0, limit).map((o) => (
          <li key={o.id}>
            <span className="oa-meta">
              {o.date ?? `约 ${o.year}`}
              {o.voteup !== undefined && ` · ${o.voteup.toLocaleString('zh-CN')} 赞同`}
            </span>
            <span className="oa-quote">{o.quote}</span>
            <a href={o.url} target="_blank" rel="noreferrer">
              读原回答 ↗
            </a>
          </li>
        ))}
      </ol>
      {sorted.length > limit && (
        <button type="button" className="text-link" onClick={() => setLimit((n) => n + 40)}>
          再看 {Math.min(40, sorted.length - limit)} 条
        </button>
      )}
    </details>
  );
}
