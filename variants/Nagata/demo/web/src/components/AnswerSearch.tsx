import { useMemo, useState } from 'react';
import type { AnswerRef, Timeline } from '../types';
import { answerLines } from '../lib/text';

interface Props {
  timeline: Timeline;
  onOpen: (result: { title: string; sub: string; term: string; answers: AnswerRef[] }) => void;
}

export function AnswerSearch({ timeline, onOpen }: Props) {
  const [query, setQuery] = useState('');
  const term = query.trim();
  const { groups, total } = useMemo(() => {
    const groups = new Map<number, Map<string, AnswerRef[]>>();
    let total = 0;
    if (term) {
      for (const answer of Object.values(timeline.answers)) {
        if (!answer.stance || !(answer.quote.includes(term) || answerLines(answer).gist?.includes(term))) continue;
        const row = groups.get(answer.year) ?? new Map<string, AnswerRef[]>();
        const cell = row.get(answer.stance) ?? [];
        cell.push(answer);
        row.set(answer.stance, cell);
        groups.set(answer.year, row);
        total++;
      }
    }
    return { groups: [...groups].sort(([a], [b]) => a - b), total };
  }, [timeline, term]);

  return (
    <section className="answer-search">
      <h2><label htmlFor="answer-keyword">搜索本题回答</label></h2>
      <input id="answer-keyword" type="search" placeholder="输入关键词" value={query} onChange={e => setQuery(e.target.value)} />
      <p aria-live="polite">{!term ? '在已标注回答的原文节选和 AI 观点概括中查找。' :
        total ? `找到 ${total} 条回答，点击数量查看原文节选。` : '没有找到包含该关键词的已标注回答。'}</p>
      {total > 0 && <div className="answer-search-scroll"><table aria-label="按年份与立场统计的命中回答">
        <thead><tr><th scope="col">年份</th>{timeline.stances.map(s => <th key={s.key} scope="col">{s.label}</th>)}</tr></thead>
        <tbody>{groups.map(([year, row]) => <tr key={year}><th scope="row">{year}</th>{timeline.stances.map(s => {
          const answers = row.get(s.key);
          return <td key={s.key}>{answers ? <button className="text-link" type="button" aria-label={`${year} 年，${s.label}，${answers.length} 条回答`}
            onClick={() => onOpen({ title: `${year} · ${s.label}`, sub: `关键词「${term}」`, term, answers })}>{answers.length}</button> : 0}</td>;
        })}</tr>)}</tbody>
      </table></div>}
    </section>
  );
}
