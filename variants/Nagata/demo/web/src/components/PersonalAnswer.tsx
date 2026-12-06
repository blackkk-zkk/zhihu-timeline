import { useState } from 'react';
import type { Bucket, Stance } from '../types';

interface Props {
  year: number;
  bucket?: Bucket;
  stances: Stance[];
}

export function PersonalAnswer({ year, bucket, stances }: Props) {
  const [draft, setDraft] = useState('');
  const [stance, setStance] = useState('');
  const selected = stances.find(s => s.key === stance);
  const count = bucket?.counts[stance] ?? 0;
  const total = bucket?.n ?? 0;
  const verdict = count * 2 === total ? '正好一半' : count * 2 > total ? '属于多数' : '属于少数';

  return (
    <section className="personal-answer" aria-labelledby="personal-answer-heading">
      <h2 id="personal-answer-heading">我的回答放在哪一年？</h2>
      <label htmlFor="personal-draft">写下你对这道题的回答</label>
      <textarea id="personal-draft" rows={2} value={draft} onChange={e => setDraft(e.target.value)} />
      {draft.trim() && <>
        <label htmlFor="personal-stance">哪种立场最接近你的回答？</label>
        <select id="personal-stance" value={stance} onChange={e => setStance(e.target.value)}>
          <option value="">选择立场</option>
          {stances.map(s => <option value={s.key} key={s.key}>{s.label}</option>)}
        </select>
        {selected && <>
          <p role="status">{year} 年 · {total ? <>
            本次样本中，持「{selected.label}」立场的回答<strong>{verdict}</strong>
            （{count}/{total} 条，{(100 * count / total).toFixed(1)}%）。
            {bucket?.status === 'thin' && '该年样本较少。'}
          </> : '本次未收录回答，无法比较。'}</p>
          <small>拖动上方时间轴或播放，查看其他年份。</small>
        </>}
      </>}
    </section>
  );
}
