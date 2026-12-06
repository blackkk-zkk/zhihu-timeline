import { useEffect } from 'react';
import type { Bucket, Timeline } from '../types';

const DATE_SOURCE = {
  created: '全部按回答的发布时间归年。',
  estimated: '回答年份由回答编号推算。',
  mixed: '能取到发布时间的按发布时间归年，取不到的由回答编号推算（页面上标「约」）。',
};
const STATUS = { ok: '可对比', thin: '仅供阅读', missing: '未收录' };

/** 样本说明：把「这些占比是怎么来的、哪里不可靠」讲清楚 */
export function SampleDrawer({ t, buckets, onClose }: { t: Timeline; buckets: Bucket[]; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="drawer" role="dialog" aria-modal="true" aria-label="样本说明" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <h2>样本说明</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>
        <p>
          本次收录 <b>{t.sample.total}</b> 条原题回答。每段至少 {t.sample.minPerBucket} 条用于主要对比。
        </p>
        <p>{DATE_SOURCE[t.sample.dateSource]}</p>
        <ul className="notes">
          {t.sample.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <table className="sample-table">
          <thead>
            <tr>
              <th>时间段</th>
              <th>样本数</th>
              {!!t.sample.estimated && <th>年份推算</th>}
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((b) => (
              <tr key={b.key} className={b.status}>
                <td className="mono">{b.label}</td>
                <td className="mono">{b.n}</td>
                {!!t.sample.estimated && <td className="mono">{b.estimated ?? 0}</td>}
                <td>{STATUS[b.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>相关问题</h3>
        <ul className="notes">
          {t.topic.questions.map((q) => (
            <li key={q.id}>
              {q.url ? (
                <a href={q.url} target="_blank" rel="noreferrer">
                  {q.title}
                </a>
              ) : (
                q.title
              )}
              {q.createdYear && <span className="muted mono">　{q.createdYear}</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
