import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Galaxy, NOW } from '../components/Galaxy';
import { YearSliceView } from '../components/YearSlice';
import { buildFeatured, buildSlices } from '../lib/pulse';
import { MiniRiver } from '../components/MiniRiver';
import { LiveGenCard } from '../components/LiveGenCard';
import { ErrorBox, Loading } from '../components/ui';
import { SAMPLED, TIER_LABEL, bigNumber, litDomains, zhihuQuestionUrl } from '../data/galaxy';
import { useLoad } from '../lib/useLoad';

/**
 * 首页：上半是一条大银河（时间从左流到此刻，分成几个领域，每个领域再分出具体问题），
 * 下面接时代切片和已整理好的问题（按领域分组的卡片墙）；浅色的下半页是全部问题的目录。
 */
export default function Home() {
  const navigate = useNavigate();
  const { data, error, loading } = useLoad(() => api.listTopics(), []);
  const [pinned, setPinned] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ x: number; y: number } | null>(null);
  // 时代切片：时间针所在的年份；没动过时停在此刻，下面展示「代表时刻」
  const slices = useMemo(() => buildSlices(data ?? [], 2011, Math.floor(NOW)), [data]);
  const featured = useMemo(() => buildFeatured(data ?? []), [data]);
  const firstYear = slices.find((sl) => sl.picks.length >= 3)?.year ?? 2013;
  const lastYear = [...slices].reverse().find((sl) => sl.present)?.year ?? Math.floor(NOW);
  const [year, setYear] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const shownYear = year ?? lastYear;
  const slice = slices.find((sl) => sl.year === shownYear);
  const goYear = (y: number) => {
    setPlaying(false);
    setYear(Math.min(lastYear, Math.max(slices.find((sl) => sl.present)?.year ?? firstYear, y)));
  };
  // 播放：从第一个像样的年份一年年走到此刻
  useEffect(() => {
    if (!playing) return;
    const id = window.setTimeout(() => {
      if (shownYear >= lastYear) setPlaying(false);
      else setYear(shownYear + 1);
    }, year === null ? 0 : 1700);
    return () => window.clearTimeout(id);
  }, [playing, shownYear, year, lastYear]);

  const domains = useMemo(() => litDomains(data ?? []), [data]);
  const all = useMemo(() => domains.flatMap((d) => d.questions.map((q) => ({ ...q, domain: d.label }))), [domains]);
  const lit = all.filter((q) => q.topicId);
  const allLit = lit.length === all.length;
  const collected = (data ?? []).reduce((n, c) => n + (c.collected ?? c.total), 0);
  const byTopic = useMemo(() => new Map((data ?? []).map((s) => [s.id, s])), [data]);

  /** 点亮的问题：镜头朝它推进，再进入长河页 */
  function openTopic(id: string, at: { x: number; y: number }) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return navigate(`/topic/${id}`);
    setLeaving(at);
    window.setTimeout(() => navigate(`/topic/${id}`), 700);
  }

  return (
    <div className="home-v3">
      <section className="era gx-hero">
        <div className="era-inner gx-head">
          <div className="gx-intro">
            <span className="era-eyebrow">知乎时间轴</span>
            <h1 className="home-title">同一个问题，答案一直在变。</h1>
            <p className="home-lede">
              把知乎上的问题按时间铺成一条银河：从 2011 年流到此刻，分成 {domains.length} 个领域、{all.length} 个问题{collected > 0 && `，共 ${collected.toLocaleString('zh-CN')} 条回答`}。每道题按年挑出高赞回答，由 AI 逐条读过、标了立场。点进任意一缕，看每一年的人怎么回答同一个问题。
            </p>
          </div>
          <div className="gx-side">
            <LiveGenCard />
          </div>
        </div>

        <div className={`gx-stage${leaving ? ' leaving' : ''}`} style={leaving ? { transformOrigin: `${leaving.x}px ${leaving.y}px` } : undefined}>
          {loading && <Loading text="正在点亮银河" />}
          {error && <ErrorBox text={error} />}
          {data && (
            <Galaxy
              summaries={data}
              query=""
              pinned={pinned}
              onPin={setPinned}
              onOpenTopic={openTopic}
              slices={slices}
              year={shownYear}
              active={year !== null}
              onYear={goYear}
            />
          )}
        </div>
        {data && slice && (
          <div className="era-inner">
            <YearSliceView
              slice={slice}
              active={year !== null}
              featured={featured}
              onNow={() => {
                setPlaying(false);
                setYear(null);
              }}
              playing={playing}
              first={firstYear}
              last={lastYear}
              onYear={goYear}
              onPlay={() => {
                setYear(firstYear);
                setPlaying(true);
              }}
              onStop={() => setPlaying(false)}
            />
          </div>
        )}

        <div className="era-inner">
          <div className="home-howto gx-legend" aria-label="怎么读这条银河">
            <span>
              <i className="core" />
              亮核 = 2011 年知乎上线
            </span>
            <span>
              <i className="arm" />
              一支 = 一个领域
            </span>
            <span>
              <i className="w" />
              一缕 = 一个问题，越粗回答越多
            </span>
            <span>
              <i className="c" />
              蓝灰橙 = 立场
            </span>
            <span>
              <i className="ring" />
              圈 = 重点候选
            </span>
            <span>
              <i className="g" />
              金针 = 拖动回到那一年
            </span>
          </div>

          <h2 className="gx-section">{allLit ? `${lit.length} 个问题，按领域看` : `已经整理好的 ${lit.length} 个问题`}</h2>
          <div className="gx-wall">
            {domains.map((d) => {
              const items = d.questions
                .filter((q) => q.topicId && byTopic.has(q.topicId))
                .sort((p, q) => (p.tier ?? 9) - (q.tier ?? 9) || p.created.localeCompare(q.created))
                .map((q) => byTopic.get(q.topicId!)!);
              if (!items.length) return null;
              return (
                <section key={d.key} className="gx-wall-domain">
                  <h3>
                    {d.label}
                    <small>{items.length} 个问题</small>
                  </h3>
                  <div className="gx-wall-grid">
                    {items.map((item) => (
                      <Link key={item.id} to={`/topic/${item.id}`} className={`gx-card${item.tier ? ' tier' : ''}`}>
                        <span className="gx-card-head">
                          <b>{item.shortTitle ?? item.title}</b>
                          {item.tier && <em>{TIER_LABEL[item.tier]}</em>}
                        </span>
                        <MiniRiver buckets={item.buckets} stances={item.stances} height={40} />
                        {item.highlight && (
                          <span className="gx-card-quote">
                            「{item.highlight.text}」<em>{item.highlight.year}</em>
                          </span>
                        )}
                        <span className="gx-card-meta">
                          {item.span.join('–')} · {item.total} 条回答
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </section>

      <div className="page home-body">
        <section className="gx-catalog">
          <header className="book-head">
            <div>
              <span className="eyebrow">问题目录 · {all.length} 个问题</span>
              <h2>银河里的每一个问题</h2>
              <p className="details-sub">回答数和浏览量是 2026 年 12 月 3 日知乎问题页上的数字。点标题进入这道题的时间线。</p>
            </div>
          </header>
          <div className="gx-domains">
            {domains.map((d) => (
              <section key={d.key} className="gx-domain">
                <h3>
                  {d.label}
                  <small>{d.questions.length} 个问题</small>
                </h3>
                <ol>
                  {[...d.questions]
                    .sort((a, b) => Number(!!b.topicId) - Number(!!a.topicId) || a.created.localeCompare(b.created))
                    .map((q) => (
                      <li key={q.id} className={q.topicId ? 'lit' : ''}>
                        <span className="gx-year">{q.created.slice(0, 4)}</span>
                        {q.topicId ? (
                          <Link to={`/topic/${q.topicId}`} className="gx-title">
                            {q.title}
                          </Link>
                        ) : (
                          <a href={zhihuQuestionUrl(q.id)} target="_blank" rel="noreferrer" className="gx-title">
                            {q.title}
                          </a>
                        )}
                        <span className="gx-stat">
                          {q.topicId ? (
                            <>
                              <em className="gx-state lit">已整理 →</em>
                              {bigNumber(q.answers)} 回答 · {bigNumber(q.views)} 浏览
                            </>
                          ) : (
                            <>
                              {q.tier && <em className="gx-state tier">{TIER_LABEL[q.tier]}</em>}
                              {bigNumber(q.answers)} 回答 · {bigNumber(q.views)} 浏览
                              {SAMPLED[q.id] && ` · 已收录 ${SAMPLED[q.id].n} 条样本`}
                            </>
                          )}
                        </span>
                      </li>
                    ))}
                </ol>
              </section>
            ))}
          </div>
        </section>

      </div>
    </div>
  );
}
