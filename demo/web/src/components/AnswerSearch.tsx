import { useMemo, useState } from 'react';
import type { AnswerRef, Timeline } from '../types';
import { PAPER } from '../lib/palette';
import { answerLines } from '../lib/text';

/**
 * 题内搜索：输入一个词，看这道题里哪一年、哪种立场的回答提到了它。
 * 在已标注回答的原文节选和 AI 观点概括里按连续文字查找（区分英文大小写）。
 * 年份从左到右排，和上面的长河同一个方向；格子里的数字是命中的回答数，颜色越深越多，点开看原话。
 * 由队友 Nagata 的改进版（variants/Nagata）移植而来，查找逻辑未变，换成了按年横排的样式。
 */
interface Props {
  timeline: Timeline;
  onOpen: (result: { title: string; sub: string; term: string; answers: AnswerRef[] }) => void;
}

const SUGGEST_MAX = 4;

export function AnswerSearch({ timeline, onOpen }: Props) {
  const [query, setQuery] = useState('');
  const term = query.trim();
  const years = useMemo(() => timeline.buckets.year.filter((b) => b.n > 0).map((b) => b.from), [timeline]);
  // 没输入时给几个可以直接点的词：取各时期的头一个时代词
  const suggestions = useMemo(() => {
    const words = Object.values(timeline.terms?.period ?? {}).flatMap((list) => list.slice(0, 2).map((x) => x.term));
    return [...new Set(words)].slice(0, SUGGEST_MAX);
  }, [timeline]);

  const { cells, total, peak } = useMemo(() => {
    const cells = new Map<string, AnswerRef[]>(); // 「年份/立场」→ 命中的回答
    let total = 0;
    let peak = 0;
    if (term) {
      for (const answer of Object.values(timeline.answers)) {
        if (!answer.stance || !(answer.quote.includes(term) || answerLines(answer).gist?.includes(term))) continue;
        const key = `${answer.year}/${answer.stance}`;
        const list = cells.get(key) ?? [];
        list.push(answer);
        cells.set(key, list);
        peak = Math.max(peak, list.length);
        total++;
      }
    }
    return { cells, total, peak };
  }, [timeline, term]);
  const first = total ? years.find((y) => timeline.stances.some((s) => cells.has(`${y}/${s.key}`))) : undefined;

  return (
    <section className="chapter answer-search">
      <header className="ch-head">
        <span className="ch-no">搜</span>
        <h3>
          <label htmlFor="answer-keyword">自己搜一个词</label>
        </h3>
        <span className="ch-rule" />
        <span className="ch-note">在已标注回答的原话和 AI 概括里找</span>
      </header>
      <div className="as-bar">
        <input id="answer-keyword" type="search" placeholder="输入一个词，看它哪一年开始出现" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={20} />
        {!term &&
          suggestions.map((w) => (
            <button key={w} type="button" className="as-chip" onClick={() => setQuery(w)}>
              {w}
            </button>
          ))}
        <p className="as-status" aria-live="polite">
          {!term ? '' : total ? `「${term}」出现在 ${total} 条回答里，最早是 ${first} 年。点数字看原话。` : `没有已标注的回答提到「${term}」。`}
        </p>
      </div>
      {total > 0 && (
        <div className="as-scroll">
          <table className="as-grid" aria-label={`按年份和立场统计提到「${term}」的回答数`}>
            <thead>
              <tr>
                <td />
                {years.map((y) => (
                  <th key={y} scope="col">
                    {String(y).slice(2)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {timeline.stances.map((s) => (
                <tr key={s.key}>
                  <th scope="row" style={{ color: PAPER[s.tone][0] }}>
                    {s.label}
                  </th>
                  {years.map((y) => {
                    const answers = cells.get(`${y}/${s.key}`);
                    return (
                      <td key={y}>
                        {answers ? (
                          <button
                            type="button"
                            aria-label={`${y} 年，${s.label}，${answers.length} 条回答`}
                            style={{ background: PAPER[s.tone][0], opacity: 0.35 + 0.65 * (answers.length / peak) }}
                            onClick={() => onOpen({ title: `${y} · ${s.label}`, sub: `提到「${term}」的回答`, term, answers })}
                          >
                            {answers.length}
                          </button>
                        ) : (
                          <i aria-hidden="true" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
