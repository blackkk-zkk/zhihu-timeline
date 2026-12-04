import type { AnswerRef, Stance } from '../types';
import { TONE } from '../lib/palette';
import { voteText, yearText } from '../lib/stats';
import { answerLines } from '../lib/text';

/** 回答摘句卡：左上角的年份「邮戳」是全站统一的时间标记 */
export function QuoteCard({ a, stances, compact }: { a: AnswerRef; stances?: Stance[]; compact?: boolean }) {
  const st = stances?.find((s) => s.key === a.stance);
  const { gist, excerpt } = answerLines(a);
  return (
    <figure className={`quote${compact ? ' compact' : ''}`}>
      <div className="quote-meta">
        <span className={`stamp${a.dateSource === 'estimated' ? ' est' : ''}`} title={a.dateSource === 'estimated' ? '年份由回答编号推算' : '回答发布年份'}>
          {yearText(a)}
        </span>
        {st && (
          <span className="stance-tag" style={{ color: TONE[st.tone] }}>
            {st.label}
          </span>
        )}
        {a.voteup !== undefined && <span className="vote">{voteText(a.voteup)}</span>}
      </div>
      {gist && <p className="quote-gist">{gist}</p>}
      <blockquote className={gist ? 'secondary' : ''}>{excerpt}</blockquote>
      <figcaption>
        {a.authorSelf && <span>{a.authorSelf}</span>}
        {a.questionTitle && !compact && <span className="q">「{a.questionTitle}」</span>}
        {a.url ? (
          <a href={a.url} target="_blank" rel="noreferrer">
            查看原回答 ↗
          </a>
        ) : (
          <span className="muted">示例摘句</span>
        )}
      </figcaption>
    </figure>
  );
}
