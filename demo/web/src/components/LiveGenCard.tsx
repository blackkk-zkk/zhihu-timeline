import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { livegen } from '../api/livegen';
import { useLoad } from '../lib/useLoad';

const EXAMPLE = '有哪些你看过五遍以上的电影？';

/**
 * 首页的实时生成入口：输入一道知乎问题的完整标题，一分钟左右得到它的时间长河。
 * 后端没开实时生成时整块不显示。下面列出最近生成过的题；还没有时给一个可以点的例子。
 */
export function LiveGenCard() {
  const navigate = useNavigate();
  const { data: status } = useLoad(() => livegen.status().catch(() => null), []);
  const { data: recent } = useLoad(() => (status?.enabled ? livegen.recent() : Promise.resolve([])), [status?.enabled]);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!status?.enabled) return null;
  // 今天的名额：访客自己的和全站的分开说
  const { limits, visitorLeft, siteLeft } = status;
  const quota =
    limits === undefined || visitorLeft === undefined || siteLeft === undefined
      ? ''
      : visitorLeft <= 0
        ? `你今天的 ${limits.perVisitor} 道生成名额用完了，明天再来；已经生成的题可以直接看`
        : siteLeft <= 0
          ? `今天全站的生成名额用完了，明天再来；已经生成的题可以直接看`
          : `今天你还能生成 ${Math.min(visitorLeft, siteLeft)} 道新题，全站还剩 ${siteLeft} 道`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await livegen.generate({ title: title.trim() });
      if (r.topicId) navigate(`/topic/${r.topicId}`);
      else if (r.jobId) navigate(`/generate/${r.jobId}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="lg-card" onSubmit={submit}>
      <div className="lg-top">
        <span className="lg-eyebrow">✦ 实时生成{status.mode === 'demo' ? ' · 演示模式' : ''}</span>
        <span className="lg-tag">约 1 分钟</span>
      </div>
      <h2 className="lg-title">换一道你关心的题</h2>
      <p className="lg-lede">输入任意一道知乎问题的标题，AI 现场读完它靠前的约 200 条回答，画出这道题自己的时间长河。</p>
      <div className="lg-field">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="知乎问题的完整标题" aria-label="知乎问题的完整标题" maxLength={200} required />
        <button type="submit" disabled={busy || title.trim().length < 4}>
          {busy ? '提交中…' : '生成 →'}
        </button>
      </div>
      {error && <p className="lg-error">{error}</p>}
      {recent?.length ? (
        <p className="lg-recent">
          <span>最近生成</span>
          {recent.slice(0, 4).map((s) => (
            <Link key={s.id} to={`/topic/${s.id}`} title={s.title}>
              {s.shortTitle ?? s.title}
            </Link>
          ))}
        </p>
      ) : (
        <p className="lg-recent">
          <span>试试</span>
          <button type="button" onClick={() => setTitle(EXAMPLE)}>
            {EXAMPLE}
          </button>
        </p>
      )}
      <p className="lg-foot">
        {quota && (
          <>
            {quota}
            <br />
          </>
        )}
        结果由 AI 生成，未经人工复核
      </p>
    </form>
  );
}
