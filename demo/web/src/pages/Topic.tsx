import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { livegen } from '../api/livegen';
import { FindingViz, ReasonStreams, StanceAlluvial } from '../components/DetailCharts';
import { TermsScroll } from '../components/TermsScroll';
import { AnswerSearch } from '../components/AnswerSearch';
import { StanceYears } from '../components/StanceYears';
import { EvidenceDrawer } from '../components/EvidenceDrawer';
import { answersIn, findings } from '../lib/analysis';
import { EraLegend, EraTimeline, chinaYear, timeOf } from '../components/EraTimeline';
import { RIVER_SKINS, SKIN_LABEL, type RiverSkin } from '../components/RiverBody';
import { SampleDrawer } from '../components/SampleDrawer';
import { ErrorBox, Loading, Seg } from '../components/ui';
import { YearReading } from '../components/YearReading';
import { PAPER } from '../lib/palette';
import { litDomains } from '../data/galaxy';
import { bucketOfYear } from '../lib/stats';
import { useLoad } from '../lib/useLoad';
import type { AnswerRef, Timeline } from '../types';

type Mode = 'year' | 'period';

/** 编年册的章节标题：编号 + 标题 + 一条细金线 */
function ChapterHead({ no, title, note }: { no: string; title: string; note?: string }) {
  return (
    <header className="ch-head">
      <span className="ch-no">{no}</span>
      <h3>{title}</h3>
      <span className="ch-rule" />
      {note && <span className="ch-note">{note}</span>}
    </header>
  );
}

/** 某一年在时间轴上的代表时刻：当年第一句金句的时间，没有就取当年最早一条回答 */
function yearMoment(t: Timeline, year: number) {
  const g = (t.goldQuotes ?? []).find((q) => q.year === year);
  if (g) return timeOf(t.answers[g.answerId]);
  const times = Object.values(t.answers).filter((a) => a.year === year).map(timeOf);
  return times.length ? Math.min(...times) : undefined;
}

/** 打开话题时播放头的位置：第一条观点线索那一年的金句，没有就是最早的回答 */
function startMoment(t: Timeline) {
  const y = t.turningPoints[0]?.year;
  return (y !== undefined && yearMoment(t, y)) || Math.min(...Object.values(t.answers).map(timeOf));
}

export default function Topic() {
  const { id = '' } = useParams();
  const { data: t, error, loading } = useLoad(() => (id.startsWith('live-') ? livegen.timeline(id) : api.getTimeline(id)), [id]);
  const { data: cases } = useLoad(() => api.listTopics(), []);
  const [params, setParams] = useSearchParams();
  // 只切出一个时期时（样本集中在一两年），按时期没法对比，固定按年
  const mode: Mode = params.get('view') === 'year' || (t?.buckets.period.length ?? 0) < 2 ? 'year' : 'period';
  const skinParam = params.get('skin') as RiverSkin | null;
  const skin: RiverSkin = skinParam && RIVER_SKINS.includes(skinParam) ? skinParam : 'flow';
  const [state, setState] = useState<{ topic: string; cursor: number; answerId?: string; touched: boolean }>();
  const [playing, setPlaying] = useState(false);
  const [showSample, setShowSample] = useState(false);
  const [focusStance, setFocusStance] = useState<string>();
  const [drawer, setDrawer] = useState<{ title: string; sub?: string; answers: AnswerRef[]; term?: string; excerpts?: Record<string, string> } | null>(null);
  const readingRef = useRef<HTMLElement>(null);

  const ready = !!t && t.topic.id === id;
  const askedYear = Number(params.get('year')) || undefined; // 从首页时代切片点进来：落在那一年
  const cursor = ready ? (state?.topic === id ? state.cursor : (askedYear !== undefined && yearMoment(t, askedYear)) || startMoment(t)) : 0;
  const answerId = state?.topic === id ? state.answerId : undefined;
  const touched = state?.topic === id && state.touched;
  const year = chinaYear(cursor);

  const span = useMemo(() => {
    if (!ready) return [0, 0] as const;
    const times = Object.values(t.answers).map(timeOf);
    return [Math.min(...times), Math.max(...times)] as const;
  }, [ready, t]);
  const coveredYears = useMemo(() => (ready ? t.buckets.year.filter((b) => b.n > 0).map((b) => b.from) : []), [ready, t]);

  const moveTo = useCallback((sec: number, aid?: string) => setState({ topic: id, cursor: sec, answerId: aid, touched: true }), [id]);

  useEffect(() => setPlaying(false), [id]);

  // 播放：播放头匀速扫过整条时间线，每年约 3 秒，总长 10–24 秒
  useEffect(() => {
    if (!playing || !ready) return;
    const [lo, hi] = span;
    const years = (hi - lo) / (365 * 86400);
    const duration = Math.min(24, Math.max(10, years * 3)) * 1000;
    let from = cursor >= hi - 86400 ? lo : cursor;
    let last = performance.now();
    let raf = 0;
    const step = (now: number) => {
      from += ((hi - lo) * (now - last)) / duration;
      last = now;
      if (from >= hi) {
        moveTo(hi);
        setPlaying(false);
        return;
      }
      moveTo(from);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // 只在开始 / 停止播放时重建动画
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, ready]);

  /** 点了某条回答或金句：播放头移到它发表的时刻；阅读面板不在视野里就滚过去 */
  /** 单击回答 / 金句：只选中，播放头移到它发表的时刻，页面不滚动 */
  const pickAnswer = (aid: string) => {
    if (!t) return;
    setPlaying(false);
    moveTo(timeOf(t.answers[aid]), aid);
  };
  /** 证据抽屉里的「在长河上定位」：选中并回到页面顶部的长河 */
  const locate = (aid: string) => {
    pickAnswer(aid);
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  };
  /** 「详情」：选中并滚到下方「这一年」面板 */
  const openDetail = (aid: string) => {
    pickAnswer(aid);
    requestAnimationFrame(() => readingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const gotoYear = (y: number) => {
    if (!t) return;
    const m = yearMoment(t, y);
    if (m !== undefined) moveTo(m);
  };

  const buckets = useMemo(() => (ready ? (mode === 'period' && t.buckets.period.length ? t.buckets.period : t.buckets.year) : []), [ready, t, mode]);
  const keyFindings = useMemo(() => (ready ? findings(t) : []), [ready, t]);
  const sel = ready ? buckets.indexOf(bucketOfYear(buckets, year)!) : -1;
  const pickBucket = useCallback(
    (i: number) => {
      const b = buckets[i];
      if (!b || !t) return;
      const y = t.buckets.year.find((x) => x.n && x.from >= b.from && x.from <= b.to)?.from;
      if (y === undefined) return;
      const m = yearMoment(t, y);
      if (m !== undefined) moveTo(m);
    },
    [buckets, t, moveTo],
  );

  // 编年册章节：左侧目录跟随滚动高亮当前章节
  // 有些新题的样本少，某个切分下一个词都没有：那就不显示词汇这一章
  const hasTerms = ready && !!t.terms && Object.values(mode === 'year' ? t.terms.year : t.terms.period).some((list) => list.length > 0);
  const present = [
    ...(hasTerms ? [{ key: 'terms', label: '词汇' }] : []),
    ...(keyFindings.length ? [{ key: 'findings', label: '结论' }] : []),
    { key: 'stance', label: '立场' },
    { key: 'reasons', label: '理由' },
  ].map((c, i) => ({ ...c, no: String(i + 1).padStart(2, '0') }));
  const chapters = [{ key: 'year', no: '', label: '这一年' }, ...present];
  const no = (key: string) => present.find((c) => c.key === key)?.no ?? '';
  const chEls = useRef<Record<string, HTMLElement | null>>({});
  const chRef = (key: string) => (el: HTMLElement | null) => {
    chEls.current[key] = el;
  };
  const chapterEl = (key: string) => (key === 'year' ? readingRef.current : chEls.current[key]);
  const [active, setActive] = useState('year');
  useEffect(() => {
    if (!ready) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const line = window.innerHeight * 0.35;
        let cur = 'year';
        for (const k of ['year', 'terms', 'findings', 'stance', 'reasons']) {
          const el = k === 'year' ? readingRef.current : chEls.current[k];
          if (el && el.getBoundingClientRect().top <= line) cur = k;
        }
        setActive(cur);
      });
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      cancelAnimationFrame(raf);
    };
  }, [ready]);

  if (error) return <ErrorBox text={error} />;
  if (loading || !ready) return <Loading text="正在读取同题回答" />;

  const first = t.buckets.year.find((b) => b.n > 0)!;
  const last = t.buckets.year[t.buckets.year.length - 1];
  const question = t.topic.questions[0];
  const yi = coveredYears.indexOf(year);
  const prevYear = [...coveredYears].reverse().find((y) => y < year);
  const nextYear = coveredYears.find((y) => y > year);

  return (
    <div className="topic-v2">
      <section className="era">
        <div className="era-inner">
          {t.generated ? (
            <nav className="era-menu" aria-label="返回">
              <Link to="/" className="era-menu-back">
                ← 回到银河
              </Link>
              <span className="lg-badge" title="AI 实时读回答生成，另一轮自动复核，没有经过人工检查">
                实时生成 · 未经人工复核 · {t.generated.at.slice(0, 10)}
              </span>
            </nav>
          ) : (
            cases && cases.length > 6 && <CaseMenu cases={cases} id={id} />
          )}
          {cases && cases.length > 1 && cases.length <= 6 && (
            <nav className="era-cases" aria-label="切换案例">
              {cases.map((c) => (
                <NavLink to={`/topic/${c.id}`} end key={c.id}>
                  {c.shortTitle ?? c.title}
                </NavLink>
              ))}
            </nav>
          )}
          <header className="era-head">
            <span className="era-eyebrow">
              知乎原题 · {first.from}–{last.to} · {t.sample.total} 条回答{t.generated ? `（${t.generated.questionAnswers ? `全题 ${t.generated.questionAnswers.toLocaleString()} 条，` : ''}读了靠前的 ${t.generated.collectedAnswers} 条，AI 读完后保留）` : ''}
            </span>
            <h1>{t.topic.title}</h1>
            {t.spotlight && <p className="era-intro">{t.spotlight.summary}</p>}
          </header>

          <EraTimeline
            t={t}
            cursor={cursor}
            playing={playing}
            touched={touched}
            onCursor={(sec) => {
              setPlaying(false);
              moveTo(sec);
            }}
            onSelectAnswer={pickAnswer}
            onOpenDetail={openDetail}
            onTogglePlay={() => setPlaying((p) => !p)}
            answerId={answerId}
            focusStance={focusStance}
            skin={skin}
          />

          <div className="era-foot">
            <button type="button" className={`era-play${playing ? ' on' : ''}`} onClick={() => setPlaying(!playing)}>
              {playing ? '❚❚ 暂停' : '▶ 播放这几年'}
            </button>
            <div className="era-skin" role="radiogroup" aria-label="长河的画法">
              {RIVER_SKINS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={skin === k}
                  className={skin === k ? 'on' : ''}
                  onClick={() => {
                    const next = new URLSearchParams(params);
                    if (k === 'flow') next.delete('skin');
                    else next.set('skin', k);
                    setParams(next, { replace: true });
                  }}
                >
                  {SKIN_LABEL[k]}
                </button>
              ))}
            </div>
            <EraLegend stances={t.stances} focus={focusStance} onFocus={setFocusStance} />
            <div className="era-links">
              {question && (
                <a href={question.url} target="_blank" rel="noreferrer">
                  在知乎打开原题 ↗
                </a>
              )}
              <button type="button" onClick={() => setShowSample(true)}>
                样本说明
              </button>
            </div>
          </div>
          <StanceYears key={id} t={t} year={year} onYear={gotoYear} onPick={setFocusStance} />
        </div>
      </section>

      <div className="page topic-body chapters">
        <nav className="chapter-nav" aria-label="本页章节">
          <span className="cn-year">{year}</span>
          {chapters.map((c) => (
            <button key={c.key} type="button" className={active === c.key ? 'on' : ''} onClick={() => chapterEl(c.key)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              {c.no && <em>{c.no}</em>}
              {c.label}
            </button>
          ))}
        </nav>

        <div className="chapters-main">
          {yi >= 0 ? (
            <YearReading
              ref={readingRef}
              t={t}
              year={year}
              answerId={answerId}
              onPrev={prevYear !== undefined ? () => gotoYear(prevYear) : undefined}
              onNext={nextYear !== undefined ? () => gotoYear(nextYear) : undefined}
              onPick={locate}
            />
          ) : (
            <section className="almanac empty" ref={readingRef}>
              <p className="empty-note">
                {year} 年这道题没有收录到回答。
                {nextYear !== undefined && (
                  <button type="button" className="text-link" onClick={() => gotoYear(nextYear)}>
                    跳到 {nextYear} 年 →
                  </button>
                )}
              </p>
            </section>
          )}

          <section className="details-v2">
            <header className="book-head">
              <div>
                <span className="eyebrow">编年册 · 本次样本 {t.sample.total} 条</span>
                <h2>这些年，看法怎么变了</h2>
                <p className="details-sub">先看每个时代在说什么，再看结论和数字；每个词、每个色块、每条小溪都能点开，看是哪些回答构成了它。</p>
              </div>
              <div className="book-cut">
                <span>时间切分</span>
                <Seg<Mode>
                  value={mode}
                  onChange={(m) => {
                    const next = new URLSearchParams(params);
                    if (m === 'year') next.set('view', 'year');
                    else next.delete('view');
                    setParams(next, { replace: true });
                  }}
                  options={[
                    { v: 'year', label: '按年' },
                    { v: 'period', label: '按时期', disabled: t.buckets.period.length < 2 },
                  ]}
                />
              </div>
            </header>

            {hasTerms && (
              <section className="chapter ts-chapter" ref={chRef('terms')}>
                <ChapterHead no={no('terms')} title="词汇：每个时代在说什么" />
                <p className="details-sub">每一段里明显比其他时段说得更多的词。正中最大的是这一段的「年度词」，其余的字越大越是这段时间特有的。把鼠标放在词上看它的意思和谁在说；点开看原话。</p>
                <div className="ch-legend ts-legend">
                  {[...t.stances]
                    .sort((p, q) => ({ pos: 0, neutral: 1, neg: 2 })[p.tone] - ({ pos: 0, neutral: 1, neg: 2 })[q.tone])
                    .map((st) => (
                      <span key={st.key}>
                        <i style={{ background: `linear-gradient(180deg, ${PAPER[st.tone][1]}, ${PAPER[st.tone][0]})` }} />
                        多半来自「{st.label}」
                      </span>
                    ))}
                  <span>
                    <i className="lg-ink" />
                    各方都在用
                  </span>
                  <span>
                    <i className="lg-gold" />
                    金线：跨时段延续的词
                  </span>
                </div>
                <TermsScroll
                  t={t}
                  buckets={buckets}
                  terms={mode === 'year' ? t.terms!.year : t.terms!.period}
                  selected={sel}
                  onPick={pickBucket}
                  onTerm={(i, term) => {
                    const b = buckets[i];
                    const ids = new Set(term.evidence);
                    const list = answersIn(t, b).filter((a) => ids.has(a.id) || a.quote.includes(term.term) || !!a.gist?.includes(term.term));
                    setDrawer({
                      title: `${b.label} · 「${term.term}」`,
                      sub: `${term.gloss ? `${term.gloss}。` : ''}这一段有 ${term.answers} 条回答提到它，是其他时段的 ${term.lift.toFixed(1)} 倍。下面是能在摘录里看到这个词的回答${term.evidenceNote ? `（${term.evidenceNote}）` : ''}。`,
                      answers: list,
                      term: term.term,
                      excerpts: term.evidenceExcerpts,
                    });
                  }}
                />
              </section>
            )}
            <AnswerSearch key={id} timeline={t} onOpen={setDrawer} />
            {keyFindings.length > 0 && (
              <section className="chapter" ref={chRef('findings')}>
                <ChapterHead no={no('findings')} title="结论" note="由数据自动算出，只用样本够的时间段" />
                <div className="findings-v2">
                  {keyFindings.map((f, i) => (
                    <button key={f.key} type="button" className="finding-card" onClick={() => f.year !== undefined && gotoYear(f.year)} disabled={f.year === undefined}>
                      <span className="finding-no">发现 0{i + 1}</span>
                      <span className="finding-big" style={{ color: PAPER[f.tone ?? 'neutral'][0] }}>
                        {f.big}
                        {f.unit && <small>{f.unit}</small>}
                      </span>
                      {f.viz && <FindingViz viz={f.viz} tone={f.tone} />}
                      <span className="finding-text">{f.text}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="chapter" ref={chRef('stance')}>
              <ChapterHead no={no('stance')} title="立场：大家站在哪一边" />
              <p className="details-sub">
                每组柱子是{mode === 'year' ? '一年' : '一个时期'}：粗柱按回答数算，旁边的细柱按赞同票算，两者不一样时，说明大家认同的和写的不是一回事。色块上是百分比，带子连着同一种立场；点色块看是哪些回答。
              </p>
              <div className="ch-legend">
                <span>
                  <i className="lg-thick" />
                  粗柱 · 按回答数
                </span>
                <span>
                  <i className="lg-thin" />
                  细柱 · 按赞同票
                </span>
                <span>
                  <i className="lg-hatch" />
                  斜线 · 少于 {t.sample.minPerBucket} 条，仅供参考
                </span>
                <span>
                  <i className="lg-tp">◆</i>
                  观点线索
                </span>
              </div>
              <StanceAlluvial
                t={t}
                buckets={buckets}
                selected={sel}
                onPick={pickBucket}
                onSegment={(i, key) => {
                  const b = buckets[i];
                  const st = t.stances.find((x) => x.key === key)!;
                  setDrawer({ title: `${b.label} · ${st.label}`, answers: answersIn(t, b).filter((a) => a.stance === key) });
                }}
              />
            </section>

            <section className="chapter" ref={chRef('reasons')}>
              <ChapterHead no={no('reasons')} title="理由：大家拿什么说话" />
              <p className="details-sub">每个理由一条小溪，越粗表示这一段越多回答提到它；按支撑的立场分组，右边是首尾两段相比的变化。点小溪上的任意位置，看那一段是哪些回答。</p>
              <ReasonStreams
                t={t}
                buckets={buckets}
                selected={sel}
                onPick={pickBucket}
                onCell={(i, key) => {
                  const b = buckets[i];
                  const r = t.reasons.find((x) => x.key === key)!;
                  const list = answersIn(t, b).filter((a) => a.reason === key);
                  setDrawer({ title: `${b.label} · 「${r.label}」`, sub: `这一段有 ${list.length} 条回答以它为主要理由。`, answers: list });
                }}
              />
            </section>

          </section>
        </div>
      </div>

      {drawer && (
        <EvidenceDrawer title={drawer.title} sub={drawer.sub} answers={drawer.answers} stances={t.stances} term={drawer.term} excerpts={drawer.excerpts} onLocate={locate} onClose={() => setDrawer(null)} />
      )}
      {showSample && <SampleDrawer t={t} buckets={buckets} onClose={() => setShowSample(false)} />}
    </div>
  );
}

/** 话题多了以后的切换：回银河 + 按领域分组的下拉 + 上一个 / 下一个 */
function CaseMenu({ cases, id }: { cases: { id: string; questionId?: string; shortTitle?: string; title: string }[]; id: string }) {
  const navigate = useNavigate();
  const groups = useMemo(
    () =>
      litDomains(cases)
        .map((d) => ({ label: d.label, items: d.questions.flatMap((q) => cases.filter((c) => c.id === q.topicId)) }))
        .filter((g) => g.items.length),
    [cases],
  );
  const flat = groups.flatMap((g) => g.items);
  const at = flat.findIndex((c) => c.id === id);
  const here = groups.find((g) => g.items.some((c) => c.id === id));
  const step = (d: number) => flat[(at + d + flat.length) % flat.length];
  return (
    <nav className="era-menu" aria-label="切换问题">
      <Link to="/" className="era-menu-back">
        ← 回到银河
      </Link>
      {here && <span className="era-menu-domain">{here.label}</span>}
      <select value={id} onChange={(e) => navigate(`/topic/${e.target.value}`)} aria-label="换一个问题">
        {groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.shortTitle ?? c.title}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {at >= 0 && (
        <span className="era-menu-step">
          <Link to={`/topic/${step(-1).id}`} title={step(-1).shortTitle ?? step(-1).title}>
            ‹ 上一个
          </Link>
          <span>
            {at + 1} / {flat.length}
          </span>
          <Link to={`/topic/${step(1).id}`} title={step(1).shortTitle ?? step(1).title}>
            下一个 ›
          </Link>
        </span>
      )}
    </nav>
  );
}
