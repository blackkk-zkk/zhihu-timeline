import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { livegen, type Job } from '../api/livegen';
import { ErrorBox, Loading } from '../components/ui';
import { TONE } from '../lib/palette';

const ORDER = { pos: 0, neutral: 1, neg: 2 } as const;

/**
 * 实时生成的过程页：每秒查一次任务进度。
 * 上面是六个步骤；左边是各年份读到了多少回答的柱子，边读边长，标注时按立场一点点染上颜色；右边是 AI 正在读的原话，一条条冒出来。
 * 完成后自动进入这道题的时间长河。
 */
export default function Generate() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    let timer = 0;
    const tick = async () => {
      try {
        const j = await livegen.job(id);
        if (!alive) return;
        setJob(j);
        if (j.state === 'done' && j.topicId) {
          timer = window.setTimeout(() => navigate(`/topic/${j.topicId}`), 1600);
          return;
        }
        if (j.state === 'failed') return;
      } catch (e) {
        if (alive) setError((e as Error).message);
        return;
      }
      timer = window.setTimeout(tick, 1000);
    };
    tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [id, navigate]);

  if (error) return <ErrorBox text={error} />;
  if (!job) return <Loading text="正在连接生成任务" />;

  const stageAt = job.stages.findIndex(([key]) => key === job.stage);
  const c = job.progress.collect;
  const years = c ? Object.keys(c.byYear).map(Number).sort((a, b) => a - b) : [];
  const peak = Math.max(1, ...years.map((y) => c!.byYear[y]));
  const stances = job.progress.schema?.stances ?? [];
  const toneOf = (key?: string) => stances.find((s) => s.key === key)?.tone;
  const labeled = job.progress.label?.byYear;
  const ordered = [...stances].sort((a, b) => ORDER[a.tone] - ORDER[b.tone]); // 柱子里从下到上：蓝、灰、橙
  const feed = [...job.events].reverse().slice(0, 14);
  const elapsed = job.startedAt ? Math.round(((job.finishedAt ?? Date.now()) - job.startedAt) / 1000) : 0;

  return (
    <div className="gen">
      <section className="era">
        <div className="era-inner">
          <nav className="era-menu">
            <Link to="/">← 回到银河</Link>
          </nav>
          <header className="era-head">
            <span className="era-eyebrow">实时生成 · 知乎原题</span>
            <h1>{job.title}</h1>
            <p className="era-intro">
              {job.state === 'queued' && `排队中，前面还有 ${job.position ?? 1} 道题在生成。`}
              {job.state === 'running' && `AI 正在读这道题的回答，已用 ${elapsed} 秒。通常一分钟左右能读完。`}
              {job.state === 'done' && (job.reused ? '这道题已经有时间长河了，正在打开……' : `读完了，用时 ${elapsed} 秒。正在打开它的时间长河……`)}
              {job.state === 'failed' && `没能生成：${job.error}`}
            </p>
          </header>

          <ol className="gen-stages">
            {job.stages.map(([key, label], i) => {
              const state = job.state === 'done' || i < stageAt ? 'done' : i === stageAt && job.state === 'running' ? 'on' : job.state === 'failed' && i === stageAt ? 'fail' : '';
              return (
                <li key={key} className={state}>
                  <i aria-hidden="true" />
                  <span>{label}</span>
                </li>
              );
            })}
          </ol>

          <div className="gen-body">
            <div className="gen-side">
              <div className="gen-stats">
                <span>
                  <b>{c?.total ?? 0}</b> 条回答
                  <em>{c?.questionTotal ? `这道题共 ${c.questionTotal.toLocaleString()} 条，读靠前的` : `已请求 ${c?.calls ?? 0} 次`}</em>
                </span>
                {job.progress.label && (
                  <span>
                    <b>{job.progress.label.kept}</b> 条已标注
                    <em>
                      读了 {job.progress.label.done}/{job.progress.label.total}，排除 {job.progress.label.excluded}
                    </em>
                  </span>
                )}
                {job.progress.review && (
                  <span>
                    <b>{job.progress.review.agree}</b> 条复核通过
                    <em>
                      改标 {job.progress.review.flipped}，剔除 {job.progress.review.dropped}
                    </em>
                  </span>
                )}
              </div>
              {years.length > 0 && (
                <div className="gen-years" aria-label="各年份读到的回答数，标注后按立场上色">
                  {years.map((y) => {
                    const done = labeled?.[y] ?? {};
                    return (
                      <span key={y} title={`${y} 年 ${c!.byYear[y]} 条`}>
                        <i style={{ height: `calc((100% - 18px) * ${(0.06 + 0.94 * (c!.byYear[y] / peak)).toFixed(3)})` }}>
                          {ordered.map((st) => (
                            <b key={st.key} style={{ height: `${((done[st.key] ?? 0) / c!.byYear[y]) * 100}%`, background: TONE[st.tone] }} />
                          ))}
                        </i>
                        <small>{String(y).slice(2)}</small>
                      </span>
                    );
                  })}
                </div>
              )}
              {stances.length > 0 && (
                <p className="gen-schema">
                  {stances.map((s) => (
                    <span key={s.key}>
                      <i style={{ background: TONE[s.tone] }} />
                      {s.label}
                    </span>
                  ))}
                </p>
              )}
            </div>
            <ol className="gen-feed" aria-live="polite">
              {feed.map((e) => (
                <li key={`${e.at}-${e.text}`} className={e.stage === 'label' ? 'gen-q' : ''}>
                  {e.stage === 'label' && <i style={{ background: TONE[toneOf(e.stance) ?? 'neutral'] }} aria-hidden="true" />}
                  {e.text}
                </li>
              ))}
            </ol>
          </div>

          {job.state === 'done' && job.topicId && (
            <Link className="ys-play gen-open" to={`/topic/${job.topicId}`}>
              打开时间长河 →
            </Link>
          )}
          {job.state === 'failed' && (
            <Link className="ys-play gen-open" to="/">
              回到银河
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
