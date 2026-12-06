import { useEffect, useState, type ReactNode } from 'react';
import type { AnswerRef, Stance } from '../types';
import { PAPER } from '../lib/palette';
import { voteText, yearText } from '../lib/stats';
import { answerLines } from '../lib/text';
import { timeOf } from './EraTimeline';

/**
 * 证据抽屉：点图上任何一个数字，列出构成它的那些回答。
 * 顶部是这批回答的概况（立场构成、合计赞同、时间跨度）；可按赞同或按时间排，按时间排时按年分组。
 * 每条：赞同长短条、答主观点（AI 整理）、原文节选（有关键词时高亮）、原回答链接、在长河上定位。
 */
interface Props {
  title: string;
  sub?: ReactNode;
  answers: AnswerRef[];
  stances: Stance[];
  term?: string; // 高亮的词（时代词汇，或题内搜索的关键词）
  excerpts?: Record<string, string>; // 按回答 id 指定的摘录：quote 里没有这个词时用
  onLocate: (id: string) => void;
  onClose: () => void;
}

type Sort = 'votes' | 'time';
const ORDER = { pos: 0, neutral: 1, neg: 2 } as const;
const grad = (tone: Stance['tone']) => `linear-gradient(180deg, ${PAPER[tone][1]}, ${PAPER[tone][0]})`;

function highlight(text: string, term?: string) {
  if (!term || !text.includes(term)) return text;
  const parts = text.split(term);
  return parts.flatMap((p, i) => (i === 0 ? [p] : [<mark key={i}>{term}</mark>, p]));
}

export function EvidenceDrawer({ title, sub, answers, stances, term, excerpts, onLocate, onClose }: Props) {
  const [sort, setSort] = useState<Sort>('votes');
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const sorted = [...answers].sort((p, q) => (sort === 'votes' ? (q.voteup ?? -1) - (p.voteup ?? -1) : timeOf(p) - timeOf(q)));
  const maxVote = Math.max(1, ...answers.map((a) => a.voteup ?? 0));
  const totalVotes = answers.reduce((s, a) => s + (a.voteup ?? 0), 0);
  const years = answers.map((a) => a.year);
  const span = years.length ? (Math.min(...years) === Math.max(...years) ? `${Math.min(...years)}` : `${Math.min(...years)}–${Math.max(...years)}`) : '';
  const mix = [...stances].sort((p, q) => ORDER[p.tone] - ORDER[q.tone]).map((st) => ({ st, n: answers.filter((a) => a.stance === st.key).length })).filter((x) => x.n > 0);

  const item = (a: AnswerRef) => {
    const st = stances.find((s) => s.key === a.stance);
    const { gist, excerpt } = answerLines(a);
    const extra = excerpts?.[a.id];
    const shown = term && !excerpt.includes(term) ? (a.quote.includes(term) ? a.quote : extra && extra.includes(term) ? extra : excerpt) : excerpt;
    return (
      <li key={a.id}>
        <div className="evidence-meta">
          <span className={`stamp${a.dateSource === 'estimated' ? ' est' : ''}`}>{yearText(a)}</span>
          {st && (
            <span className="stance-tag" style={{ color: PAPER[st.tone][0] }}>
              {st.label}
            </span>
          )}
          {typeof a.voteup === 'number' && (
            <span className="ev-vote">
              <span className="ev-bar">
                <i style={{ width: `${Math.max(2, (a.voteup / maxVote) * 100)}%`, background: grad(st?.tone ?? 'neutral') }} />
              </span>
              {voteText(a.voteup)}
            </span>
          )}
        </div>
        {gist && (
          <p className="evidence-gist">
            {term && gist.includes(term) && !shown.includes(term) && <small>只在 AI 概括里出现 · </small>}
            {highlight(gist, term)}
          </p>
        )}
        <blockquote className={gist ? 'secondary' : ''}>{highlight(shown, term)}</blockquote>
        <div className="evidence-actions">
          <button
            type="button"
            className="text-link"
            onClick={() => {
              onLocate(a.id);
              onClose();
            }}
          >
            在长河上定位 ↑
          </button>
          {a.url && (
            <a href={a.url} target="_blank" rel="noreferrer">
              读原回答 ↗
            </a>
          )}
        </div>
      </li>
    );
  };

  // 按时间排时按年分组
  const groups: { year: number; list: AnswerRef[] }[] = [];
  if (sort === 'time')
    for (const a of sorted) {
      const g = groups[groups.length - 1];
      if (g && g.year === a.year) g.list.push(a);
      else groups.push({ year: a.year, list: [a] });
    }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="drawer evidence" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span className="eyebrow">这个数字背后的回答</span>
            <h2>{title}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>
        {sub && <p className="evidence-sub">{sub}</p>}

        {answers.length > 0 && (
          <div className="ev-summary">
            <div className="ev-stats">
              <span>
                <b>{answers.length}</b> 条回答
              </span>
              <span>
                <b>{totalVotes.toLocaleString('zh-CN')}</b> 个赞同
              </span>
              <span>
                <b>{span}</b>
              </span>
            </div>
            {mix.length > 0 && (
              <>
                <div className="ev-mix">
                  {mix.map(({ st, n }) => (
                    <span key={st.key} style={{ flexGrow: n, background: grad(st.tone) }} />
                  ))}
                </div>
                <div className="ev-mix-labels">
                  {mix.map(({ st, n }) => (
                    <span key={st.key} style={{ color: PAPER[st.tone][0] }}>
                      {st.label} {n}
                    </span>
                  ))}
                </div>
              </>
            )}
            <div className="ev-sort" role="radiogroup" aria-label="排序">
              {(
                [
                  ['votes', '按赞同'],
                  ['time', '按时间'],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={sort === k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {sort === 'votes' ? (
          <ol className="evidence-list">{sorted.map(item)}</ol>
        ) : (
          groups.map((g) => (
            <div key={g.year} className="ev-group">
              <h3 className="ev-year">
                {g.year}
                <small>{g.list.length} 条</small>
              </h3>
              <ol className="evidence-list">{g.list.map(item)}</ol>
            </div>
          ))
        )}
        {sorted.length === 0 && <p className="empty-note">这个格子里没有收录到回答。</p>}
      </div>
    </div>
  );
}
