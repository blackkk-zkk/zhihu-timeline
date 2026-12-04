import { useState } from 'react';
import type { Bucket, Timeline } from '../types';
import { TONE } from '../lib/palette';
import { pct, shares, turningPointsIn } from '../lib/stats';
import { QuoteCard } from './QuoteCard';

interface Props {
  t: Timeline;
  b: Bucket;
  onPrev?: () => void;
  onNext?: () => void;
}

/** 右侧详情：选中时间段的立场构成、一句话概括、转折点和代表性回答 */
export function BucketDetail({ t, b, onPrev, onNext }: Props) {
  const [visible, setVisible] = useState(8);
  const s = shares(b, t.stances);
  const tps = turningPointsIn(t.turningPoints, b);
  return (
    <aside className="detail card" aria-live="polite">
      <div className="detail-head">
        <button type="button" className="icon-btn" onClick={onPrev} disabled={!onPrev} aria-label="上一段">
          ‹
        </button>
        <div className="detail-title">
          <span className="detail-year">{b.label}</span>
          <span className="detail-n">
            {b.n} 条样本
            {b.status === 'thin' && <em className="badge warn">样本不足</em>}
          </span>
        </div>
        <button type="button" className="icon-btn" onClick={onNext} disabled={!onNext} aria-label="下一段">
          ›
        </button>
      </div>

      {!s ? (
        <p className="empty-note">本地 Demo 在这段没有收录回答。你可以在样本说明中查看收录范围。</p>
      ) : (
        <>
          {!!b.estimated && <p className="meta">本段 {b.estimated} 条回答的年份由编号推算</p>}
          <div className="mix">
            <div className="mix-bar">
              {t.stances.map((st) => (
                <span key={st.key} style={{ flexGrow: s[st.key], background: TONE[st.tone] }} />
              ))}
            </div>
            <div className="mix-labels">
              {t.stances.map((st) => (
                <span key={st.key}>
                  <i style={{ background: TONE[st.tone] }} />
                  {st.label} <b>{pct(s[st.key])}</b>
                </span>
              ))}
            </div>
          </div>
          {b.status === 'thin' && (
            <p className="warn-note">这一段只有 {b.n} 条样本，少于 {t.sample.minPerBucket} 条，占比波动会很大，仅供参考。</p>
          )}
          {tps.map((p) => (
            <div key={p.title} className="tp-note">
              <span className="tp-year">{p.year} 观点线索</span>
              <b>{p.title}</b>
              {p.detail && <p>{p.detail}</p>}
              <div className="tp-sources">
                {p.evidence.map((id) => {
                  const answer = t.answers[id];
                  return answer?.url && <a key={id} href={answer.url} target="_blank" rel="noreferrer">查看 {answer.year} 年依据</a>;
                })}
              </div>
            </div>
          ))}
          {b.summary && <p className="detail-summary">{b.summary}</p>}
          {b.reps.length > 0 && (
            <>
              <h4 className="detail-sub">这一段的回答</h4>
              <div className="quotes">
                {b.reps.slice(0, visible).map((id) => t.answers[id] && <QuoteCard key={id} a={t.answers[id]} stances={t.stances} />)}
              </div>
              {visible < b.reps.length && (
                <button type="button" className="btn ghost" onClick={() => setVisible((count) => count + 8)}>
                  再看 {Math.min(8, b.reps.length - visible)} 条（剩 {b.reps.length - visible} 条）
                </button>
              )}
            </>
          )}
        </>
      )}
    </aside>
  );
}
