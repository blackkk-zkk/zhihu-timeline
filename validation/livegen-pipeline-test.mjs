// 实时生成的离线联调测试：不联网、不花钱。用假的知乎搜索和假的模型接口（按 OpenAI 兼容格式回包），
// 跑一遍真实的任务调度 → 采集 → 分类表 → 标注 → 复核 → 转折点 → 组装 → 保存，检查各环节的数据能接上。
// 也测：主模型失败时切到备用模型、摘句不是原文时排除、复核改标/剔除、预算用完时报错、搜索额度受限时停止。
// 用法：node validation/livegen-pipeline-test.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { galaxyTopics } from '../server/data/galaxy-topics.mjs';
import { timelines } from '../server/timeline.mjs';
import { createGenerator } from '../server/livegen/job.mjs';
import { createLLM, Ledger } from '../server/livegen/llm.mjs';
import { labelAnswers, locateQuote } from '../server/livegen/pipeline.mjs';
import { cleanTitle, dailyQuota, plainText, zhihuCli, zhihuKeys, zhihuSecrets } from '../server/livegen/collect.mjs';
import { dateAnswer } from '../server/livegen/dating.mjs';

const TOPIC = 'coder-35';
const def = galaxyTopics.find((t) => t.id === TOPIC);
const manual = Object.values(timelines.get(TOPIC).answers).filter((a) => a.stance && a.quote); // 人工整理过的全部回答
const dated = manual.filter((a) => a.createdAt); // 其中有准确发布时间的
const manualById = new Map(manual.map((a) => [a.id, a]));
const sec = (iso) => Math.round(Date.parse(iso) / 1000);
const textOf = (a) => `${a.gist ?? '这是一段观点概括'}。${a.quote} 以下是正文的其余部分。`;

// ── 假的知乎接口 ──
// 回答列表：按赞同数排好的全部回答，每页 50 条，只给链接和摘要（摘要里带高亮标签）
// 搜索：题目原文 → 高赞 10 条；「题目 YYYY年」→ 那一年 10 条，带准确时间和赞同数
const ranked = [...manual].sort((a, b) => (b.voteup ?? 0) - (a.voteup ?? 0));
const urlOf = (a) => `https://www.zhihu.com/question/${def.questionId}/answer/${a.id}`;
function fakeCli({ stopAfter = Infinity } = {}) {
  let calls = 0;
  const cli = async (args) => {
    calls++;
    if (calls > stopAfter) return { code: 30001, data: null };
    if (args[0] === 'question') {
      const offset = Number(args[args.indexOf('--offset') + 1]);
      const Items = ranked.slice(offset, offset + 50).map((a) => ({ ContentType: 'answer', ContentToken: a.id, Url: urlOf(a), Summary: `<em>程序员</em>${textOf(a)}` }));
      Items.push({ ContentType: 'answer', ContentToken: '9', Url: 'https://www.zhihu.com/question/1/answer/9', Summary: '别的题下的回答，应被过滤掉，不能混进来' });
      return { code: 0, data: { Items, Paging: { IsEnd: offset + 50 >= ranked.length, NextOffset: offset + 50, Totals: ranked.length } } };
    }
    const query = args[args.indexOf('--query') + 1];
    const year = Number(/ (\d{4})年$/u.exec(query)?.[1]);
    const pool = year ? dated.filter((a) => a.year === year) : ranked.filter((a) => a.createdAt);
    const Items = pool.slice(0, 10).map((a) => ({
      Title: `<em>程序员</em>${def.title.replace('程序员', '')}`, Url: urlOf(a), CreateTime: sec(a.createdAt), EditTime: a.editedAt ? sec(a.editedAt) : null, VoteUpCount: a.voteup ?? 0, ContentText: `程序员${textOf(a)}这是搜索给出的更长的正文。`,
    }));
    Items.unshift({ Title: '程序员 35 岁以后都去哪了？', Url: 'https://www.zhihu.com/question/1/answer/2', CreateTime: 1600000000, VoteUpCount: 1, ContentText: '别的题下的回答，应被过滤掉，不能混进来' });
    if (query.includes('搜不到')) return { code: 0, data: { Items: Items.slice(0, 1) } };
    return { code: 0, data: { Items } };
  };
  cli.count = () => calls;
  return cli;
}

// ── 假的模型接口：看提示词判断是哪一步，回合规的 JSON ──
function fakeModel({ failFirst = 0 } = {}) {
  const seen = { deepseek: 0, glm: 0 };
  let failures = failFirst;
  const reply = (obj, req) => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: JSON.stringify(obj) } }], usage: { prompt_tokens: Math.round(req.length / 1.6), completion_tokens: Math.round(JSON.stringify(obj).length / 1.6) } }),
  });
  const fetchImpl = async (url, init) => {
    const name = url.includes('deepseek') ? 'deepseek' : 'glm';
    seen[name]++;
    if (name === 'deepseek' && failures > 0) {
      failures--;
      return { ok: false, status: 503, json: async () => ({}) };
    }
    const { messages } = JSON.parse(init.body);
    const user = messages[1].content;
    if (user.includes('"verdict"')) {
      const ids = [...user.matchAll(/^<(\d+)> 摘句/gmu)].map((m) => m[1]);
      return reply({ items: ids.map((id, i) => {
        if (i === 0) return { id, verdict: 'drop', why: '测试剔除' };
        if (i === 1) {
          const cur = manualById.get(id);
          const other = def.reasons.find((r) => r.stance !== cur.stance);
          return { id, verdict: 'flip', stance: other.stance, reason: other.key, why: '测试改标' };
        }
        return { id, verdict: 'ok' };
      }) }, user);
    }
    if (user.includes('"exclude"')) {
      const blocks = [...user.matchAll(/^<(\d+)> \[(\d{4})\] (.+)$/gmu)];
      return reply({ items: blocks.map(([, id, , text], i) => {
        const m = manualById.get(id);
        if (i === 0) return { id, exclude: '玩笑段子不计入' };
        if (i === 1) return { id, stance: m.stance, reason: m.reason, gist: '摘句是编的', quote: '这句话原文里根本没有出现过的摘句', confidence: 'high' };
        return { id, stance: m.stance, reason: m.reason, gist: m.gist ?? '测试用的观点概括', quote: m.quote.slice(0, 40), confidence: 'high' };
      }) }, user);
    }
    if (user.includes('"headline"')) {
      const rows = [...user.matchAll(/^ {2}<(\d+)> /gmu)].map((m) => m[1]).map((id) => manualById.get(id)).filter(Boolean);
      const byYear = Object.groupBy(rows, (a) => a.year);
      const years = Object.keys(byYear).filter((y) => byYear[y].length >= 2).slice(0, 3);
      const picks = (header) => {
        const part = user.split(header)[1]?.split('\n各')[0].split('\n\n')[0] ?? '';
        return Object.fromEntries([...part.matchAll(/^ {2}(\S+)：(.+)$/gmu)].map(([, k, list]) => [k, list.split('、').slice(0, 3)]));
      };
      return reply({
        headline: '从相信技术能养老，到默认三十五岁要转型',
        turningPoints: years.map((y) => ({ year: Number(y), title: `${y} 年的转向`, detail: '测试用的说明文字', evidence: byYear[y].slice(0, 2).map((a) => a.id) })),
        gold: rows.slice(0, 5).map((a, i) => ({ answerId: a.id, text: a.quote.slice(0, 20), note: `${a.year} 年 · 测试`, featured: i === 0 })),
        terms: { period: picks('各时期统计上多提的词（候选）：'), year: picks('各年份统计上多提的词（候选）：') },
      }, user);
    }
    // 分类表
    return reply({ shortTitle: def.shortTitle, stances: def.stances.map(({ key, label, tone }) => ({ key, label, tone })), reasons: def.reasons.map(({ key, label, stance }) => ({ key, label, stance })), guide: '测试用的判断指引' }, user);
  };
  return { fetchImpl, seen };
}

const env = { LIVEGEN_DEEPSEEK_KEY: 'test', LIVEGEN_GLM_KEY: 'test', LIVEGEN_GLM_MODEL: 'glm-test', LIVEGEN_DEEPSEEK_BASE: 'http://deepseek.invalid', LIVEGEN_GLM_BASE: 'http://glm.invalid' };
const until = async (gen, id) => {
  for (let i = 0; i < 600; i++) {
    const j = gen.job(id);
    if (j.state === 'done' || j.state === 'failed') return j;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('任务超时');
};
const dir = mkdtempSync(join(tmpdir(), 'zt-livegen-test-'));
const url = `https://www.zhihu.com/question/${def.questionId}`;

try {
  // 1. 正常流程，主模型前两次失败 → 第一次调用切到备用模型
  const model = fakeModel({ failFirst: 2 });
  const ledger = new Ledger(join(dir, 'ledger.json'), 20);
  const listQuota = dailyQuota(join(dir, 'list-quota.json'), 90);
  const gen = createGenerator({ dataDir: dir, cli: fakeCli(), makeLLM: () => createLLM({ env, ledger, fetchImpl: model.fetchImpl }), listQuota });
  const { jobId } = gen.submit({ url, title: def.title, fromYear: 2014 });
  const job = await until(gen, jobId);
  assert.equal(job.state, 'done', job.error);
  assert.ok(job.usage.provider.glm >= 1 && job.usage.provider.deepseek >= 1, '应该用到了备用模型');
  const built = gen.store.get(job.topicId);
  const t = built.timeline;
  const samples = Object.values(t.answers);
  assert.ok(samples.length >= 150, `样本太少 ${samples.length}`);
  assert.equal(listQuota.remaining(), 86, '读了 4 页回答列表');
  assert.equal(built.summary.generated.questionAnswers, ranked.length);
  // 列表来的回答时间是推算的，搜索到的是准确的
  const estimated = samples.filter((a) => a.dateSource === 'estimated');
  const created = samples.filter((a) => a.dateSource === 'created');
  assert.ok(estimated.length >= 80 && created.length >= 10, `推算 ${estimated.length} / 准确 ${created.length}`);
  assert.ok(estimated.every((a) => a.approxAt && !a.createdAt), '推算的回答只有 approxAt');
  assert.ok(created.every((a) => a.createdAt && a.voteup !== undefined), '搜索到的回答有准确时间和赞同数');
  assert.ok(!samples.some((a) => a.quote.includes('<em>')), '摘句里不能有高亮标签');
  assert.ok(!samples.some((a) => a.gist === '摘句是编的'), '编造的摘句应被排除');
  assert.ok(t.turningPoints.length >= 2, '转折点');
  assert.ok((t.goldQuotes ?? []).length >= 4, '金句');
  const periodTerms = Object.values(t.terms.period).flat();
  assert.ok(periodTerms.length > 0, '时代词');
  assert.ok(built.summary.generated?.at, '生成标记');
  assert.ok(existsSync(join(dir, `live-${def.questionId}.json`)), '结果已保存');
  // 保存的结果里不能有正文：没有 text 字段，任何字符串都不超过 120 字（判断指引除外，上限 160）
  const saved = JSON.parse(readFileSync(join(dir, `live-${def.questionId}.json`), 'utf8'));
  const walk = (v, path) => {
    if (typeof v === 'string') assert.ok([...v].length <= (path.endsWith('.guide') ? 160 : 120), `过长的字符串 ${path}`);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
      if (!path.includes('goldPicks')) assert.notEqual(k, 'text', `保存了正文 ${path}.${k}`);
      walk(x, `${path}.${k}`);
    }
  };
  walk(saved, '$');
  assert.ok(ledger.remaining() < 20, '账本记账');
  assert.deepEqual(gen.submit({ url, title: def.title }), { topicId: job.topicId }, '同一道题直接用缓存');
  console.log('✓ 正常流程', { answers: samples.length, turningPoints: t.turningPoints.length, gold: t.goldQuotes.length, terms: periodTerms.length, yuan: job.usage.yuan.toFixed(4), seconds: (job.finishedAt - job.startedAt) / 1000 });

  // 2. 重启后从目录读回缓存
  const again = createGenerator({ dataDir: dir, cli: fakeCli(), makeLLM: () => createLLM({ env, ledger, fetchImpl: model.fetchImpl }) });
  assert.deepEqual(again.submit({ title: def.title }), { topicId: job.topicId });
  // 只输入标题（不完整也行）：搜索找到这道题，换成知乎上的原标题；这道题已经生成过 → 直接打开，名额退回
  {
    const refunded = [];
    const byTitle = createGenerator({ dataDir: dir, cli: fakeCli(), makeLLM: () => createLLM({ env, ledger, fetchImpl: model.fetchImpl }), onRefund: (meta) => refunded.push(meta) });
    assert.deepEqual(byTitle.submit({ title: def.title }), { topicId: job.topicId }, '标题和已生成的题一样：不用搜，直接打开');
    const partial = byTitle.submit({ title: '程序员工作只能做到35岁吗', meta: 'ip-1' });
    assert.ok(partial.jobId && partial.fresh);
    const jp = await until(byTitle, partial.jobId);
    assert.equal(jp.state, 'done', jp.error);
    assert.equal(jp.title, def.title, '换成知乎上的原标题');
    assert.equal(jp.topicId, job.topicId);
    assert.equal(jp.reused, true);
    assert.deepEqual(refunded, ['ip-1']);
    // 标题对不上任何问题：报错并退回名额
    const wrong = await until(byTitle, byTitle.submit({ title: '一道搜不到的奇怪问题到底是什么', meta: 'ip-2' }).jobId);
    assert.equal(wrong.state, 'failed');
    assert.match(wrong.error, /没有找到标题一致的问题/u);
    assert.deepEqual(refunded, ['ip-1', 'ip-2']);
    // 名额用完时不新建任务，但已有的照样能打开
    assert.throws(() => byTitle.submit({ title: '另一道还没有生成过的知乎问题' }, { deny: '你今天的生成名额用完了（每位访客每天 5 道），明天再来。' }), (e) => e.status === 429 && /每位访客每天 5 道/u.test(e.message));
    assert.deepEqual(byTitle.submit({ title: def.title }, { deny: '今天全站的生成名额用完了' }), { topicId: job.topicId });
    assert.throws(() => byTitle.submit({ title: url }), /完整标题/u, '只有链接没有标题');
    console.log('✓ 只输入标题：找到题目并换成原标题；已有的直接打开；找不到时报错；名额退回');
  }
  // 全新的题只凭标题生成
  {
    const fresh = createGenerator({ dataDir: join(dir, 't'), cli: fakeCli(), makeLLM: () => createLLM({ env, ledger, fetchImpl: fakeModel().fetchImpl }) });
    const jt = await until(fresh, fresh.submit({ title: def.title }).jobId);
    assert.equal(jt.state, 'done', jt.error);
    assert.equal(jt.questionId, def.questionId);
    assert.ok(!jt.reused && jt.topicId === `live-${def.questionId}`);
    console.log('✓ 全新的题只凭标题生成');
  }
  // 后端没配知乎凭证：报错说清原因
  {
    const noCred = async () => ({ code: null, data: null, error: { code: 'KEYCHAIN_UNAVAILABLE', message: '系统密钥链不可用' } });
    const g = createGenerator({ dataDir: join(dir, 'n'), cli: noCred, makeLLM: () => createLLM({ env, ledger, fetchImpl: fakeModel().fetchImpl }) });
    const a = await until(g, g.submit({ title: def.title, url }).jobId);
    assert.match(a.error, /ZHIHU_ACCESS_SECRET 没有生效/u);
    const b = await until(g, g.submit({ title: def.title }).jobId);
    assert.match(b.error, /ZHIHU_ACCESS_SECRET 没有生效/u);
    console.log('✓ 没配知乎凭证时报错说清原因：', a.error);
  }

  // 已人工整理过的题：直接给整理好的话题，不生成
  const curated = createGenerator({ dataDir: join(dir, 'k'), cli: fakeCli(), makeLLM: () => createLLM({ env, ledger, fetchImpl: model.fetchImpl }), known: new Map([[def.questionId, { topicId: TOPIC, title: def.title }]]) });
  assert.deepEqual(curated.submit({ url, title: def.title }), { topicId: TOPIC });
  assert.deepEqual(curated.submit({ title: def.title }), { topicId: TOPIC });
  console.log('✓ 重启后读回缓存；已整理的题直接打开整理好的那一页');

  // 3. 预算用完
  const broke = new Ledger(join(dir, 'ledger-broke.json'), 0);
  const gen3 = createGenerator({ dataDir: join(dir, 'b'), cli: fakeCli(), makeLLM: () => createLLM({ env, ledger: broke, fetchImpl: fakeModel().fetchImpl }) });
  const j3 = await until(gen3, gen3.submit({ url, title: def.title, fromYear: 2014 }).jobId);
  assert.equal(j3.state, 'failed');
  assert.match(j3.error, /预算/u);
  console.log('✓ 预算用完时报错：', j3.error);

  // 4. 接口额度受限：第 2 次调用起返回限流码 → 立即停止，用已读到的第 1 页（50 条）继续生成
  const cli4 = fakeCli({ stopAfter: 1 });
  const gen4 = createGenerator({ dataDir: join(dir, 'c'), cli: cli4, makeLLM: () => createLLM({ env, ledger, fetchImpl: fakeModel().fetchImpl }) });
  const j4 = await until(gen4, gen4.submit({ url, title: def.title }).jobId);
  assert.equal(j4.state, 'done', j4.error);
  assert.ok(j4.events.some((e) => e.text.includes('额度或频率受限')), '应提示接口受限');
  assert.equal(cli4.count(), 2, '碰到限流码后不再调用');
  // 第 1 次调用就受限 → 一条都读不到 → 报错
  const gen4b = createGenerator({ dataDir: join(dir, 'c2'), cli: fakeCli({ stopAfter: 0 }), makeLLM: () => createLLM({ env, ledger, fetchImpl: fakeModel().fetchImpl }) });
  const j4b = await until(gen4b, gen4b.submit({ url, title: def.title }).jobId);
  assert.equal(j4b.state, 'failed');
  // 我们自己的列表日额度：剩 1 页时只读 1 页继续；用完时报错
  const tight = dailyQuota(join(dir, 'tight.json'), 1);
  const gen4c = createGenerator({ dataDir: join(dir, 'c3'), cli: fakeCli(), makeLLM: () => createLLM({ env, ledger, fetchImpl: fakeModel().fetchImpl }), listQuota: tight });
  const j4c = await until(gen4c, gen4c.submit({ url, title: def.title }).jobId);
  assert.equal(j4c.state, 'done', j4c.error);
  assert.equal(tight.remaining(), 0);
  const gen4d = createGenerator({ dataDir: join(dir, 'c4'), cli: fakeCli(), makeLLM: () => createLLM({ env, ledger, fetchImpl: fakeModel().fetchImpl }), listQuota: tight });
  const j4d = await until(gen4d, gen4d.submit({ url, title: def.title }).jobId);
  assert.equal(j4d.state, 'failed');
  assert.match(j4d.error, /额度已经用完/u);
  console.log('✓ 接口受限时停止并用已有的继续；一条都读不到时报错：', j4b.error, '｜', j4d.error);

  // 5. 并发请求不能一起冲过预算：8 个请求同时发，每个最坏 0.1 元，全站上限 0.35 元 → 最多放行 3 个，实际花费不超过上限
  {
    const slow = async () => {
      await new Promise((r) => setTimeout(r, 30));
      return { ok: true, json: async () => ({ choices: [{ message: { content: '{"ok":1}' } }], usage: { prompt_tokens: 10_000, completion_tokens: 5_000 } }) };
    };
    const cap = new Ledger(join(dir, 'ledger-cap.json'), 0.35);
    // 价格 0/20 元每百万：最坏 = 5,000 token × 20 / 1e6 = 0.1 元；实际回包也是 0.1 元
    const llm = createLLM({ env: { ...env, LIVEGEN_DEEPSEEK_PRICE_IN: '0', LIVEGEN_DEEPSEEK_PRICE_OUT: '20', LIVEGEN_GLM_KEY: '' }, ledger: cap, maxJobYuan: 100, fetchImpl: slow });
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => llm.call({ system: 's', user: 'u', maxTokens: 5_000 })));
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.name === 'BudgetError'), '被拒的应是预算错误');
    assert.ok(cap.spentToday() <= 0.35 + 1e-9, `全站花费超了上限：${cap.spentToday()}`);
    assert.equal(ok, 3);
    console.log('✓ 并发请求按预留算预算：8 个只放行', ok, '个，花费', cap.spentToday(), '元 ≤ 0.35');

    // 单次生成的上限：同样的请求，单次上限 0.25 元 → 只放行 2 个
    const llm2 = createLLM({ env: { ...env, LIVEGEN_DEEPSEEK_PRICE_IN: '0', LIVEGEN_DEEPSEEK_PRICE_OUT: '20', LIVEGEN_GLM_KEY: '' }, ledger: new Ledger(join(dir, 'ledger-cap2.json'), 20), maxJobYuan: 0.25, fetchImpl: slow });
    const r2 = await Promise.allSettled(Array.from({ length: 8 }, () => llm2.call({ system: 's', user: 'u', maxTokens: 5_000 })));
    assert.equal(r2.filter((r) => r.status === 'fulfilled').length, 2);
    assert.ok(llm2.usage.yuan <= 0.25 + 1e-9);
    assert.match(r2.find((r) => r.status === 'rejected').reason.message, /本次生成的花费已到上限/u);
    console.log('✓ 单次生成上限：放行 2 个，花费', llm2.usage.yuan.toFixed(2), '元 ≤ 0.25');

    // 超时 / 断网：按最坏情况记账；HTTP 错误不记
    const dead = new Ledger(join(dir, 'ledger-dead.json'), 20);
    const llm3 = createLLM({ env: { ...env, LIVEGEN_DEEPSEEK_PRICE_IN: '0', LIVEGEN_DEEPSEEK_PRICE_OUT: '20', LIVEGEN_GLM_KEY: '' }, ledger: dead, fetchImpl: async () => { throw new Error('timeout'); } });
    await assert.rejects(llm3.call({ system: 's', user: 'u', maxTokens: 5_000 }));
    assert.ok(Math.abs(dead.spentToday() - 0.2) < 1e-9, `两次超时应记 0.2 元，实际 ${dead.spentToday()}`);
    const http = new Ledger(join(dir, 'ledger-http.json'), 20);
    const llm4 = createLLM({ env: { ...env, LIVEGEN_GLM_KEY: '' }, ledger: http, fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }) });
    await assert.rejects(llm4.call({ system: 's', user: 'u', maxTokens: 1000 }));
    assert.equal(http.spentToday(), 0);
    assert.equal(http.remaining(), 20, '失败后预留应全部退回');
    console.log('✓ 超时按最坏情况记账，HTTP 错误不记，预留都已退回');
  }

  // 5b. 推理模式的三层对策
  {
    const bodies = [];
    const reply = (content, extra = {}) => ({ ok: true, json: async () => ({ choices: [{ message: { content }, finish_reason: 'stop', ...extra.choice }], usage: { prompt_tokens: 100, completion_tokens: 100, ...extra.usage } }) });
    // ① 接口不认 thinking 参数（HTTP 400）→ 去掉重发，之后不再带
    const strict = createLLM({ env: { ...env, LIVEGEN_GLM_KEY: '' }, fetchImpl: async (u, init) => {
      const b = JSON.parse(init.body);
      bodies.push(b);
      return b.thinking ? { ok: false, status: 400, json: async () => ({}) } : reply('{"a":1}');
    } });
    assert.deepEqual(await strict.call({ system: 's', user: 'u', maxTokens: 500 }), { a: 1 });
    await strict.call({ system: 's', user: 'u', maxTokens: 500 });
    assert.deepEqual(bodies.map((b) => !!b.thinking), [true, false, false]);
    // ②③ 推理关不掉：第一次被截断（思考用掉 1,100）→ 加倍额度重试成功；之后的请求自动多给思考的额度
    const limits = [];
    let n = 0;
    const thinker = createLLM({ env: { ...env, LIVEGEN_GLM_KEY: '' }, fetchImpl: async (u, init) => {
      limits.push(JSON.parse(init.body).max_tokens);
      return n++ === 0
        ? reply('{"a":', { choice: { finish_reason: 'length' }, usage: { completion_tokens: 1200, completion_tokens_details: { reasoning_tokens: 1100 } } })
        : reply('好的，结果如下：\n```json\n{"a":2}\n```', { usage: { completion_tokens_details: { reasoning_tokens: 900 } } });
    } });
    assert.deepEqual(await thinker.call({ system: 's', user: 'u', maxTokens: 1200 }), { a: 2 });
    await thinker.call({ system: 's', user: 'u', maxTokens: 1200 });
    assert.equal(limits[0], 1200);
    assert.ok(limits[1] >= 3400 && limits[2] >= 2800, `重试和后续请求应加额度：${limits}`);
    console.log('✓ 推理模式：不认参数时去掉重发；被截断时加额度重试', limits.join(' → '));
  }

  // 5c. 由回答编号推算年份：和这道题人工数据里的准确年份对比
  {
    const known = dated.filter((a) => a.dateSource === 'created');
    const hit = known.filter((a) => dateAnswer(a.id)?.year === a.year).length;
    assert.ok(hit / known.length >= 0.97, `年份一致率 ${hit}/${known.length}`);
    console.log(`✓ 编号推算年份：${hit}/${known.length} 条和准确年份一致`);
  }

  // 5d. 摘句定位：标点写法不同、两句拼接都能在原文里找到；编造的找不到
  {
    const text = '我今年36了，“35岁危机”这个说法……其实是公司不想养人。能力强的，老板抢着留！转管理也是一条路，但不是所有人都适合。';
    assert.equal(locateQuote(text, '"35岁危机"这个说法...其实是公司不想养人'), '“35岁危机”这个说法……其实是公司不想养人。');
    assert.equal(locateQuote(text, '35岁危机其实是公司不想养人，能力强的老板抢着留'), '其实是公司不想养人。能力强的，老板抢着留！');
    assert.equal(locateQuote(text, '转管理也是一条路，但不是所有人都适合。'), '转管理也是一条路，但不是所有人都适合。');
    assert.equal(locateQuote(text, '程序员吃的是青春饭，三十五岁必然被淘汰'), null);
    for (const q of ['"35岁危机"这个说法...其实是公司不想养人', '35岁危机其实是公司不想养人，能力强的老板抢着留']) assert.ok(text.includes(locateQuote(text, q)), '定位结果必须逐字出自原文');
    console.log('✓ 摘句定位：标点不同、两句拼接能找到，编造的找不到');
  }

  // 5e. 一批里有一条让模型回复坏掉：拆成两半重试，其余九条不受连累
  {
    const answers = ranked.slice(0, 10).map((a) => ({ id: a.id, year: a.year, createdAt: null, approxAt: 1, dateSource: 'estimated', text: textOf(a) }));
    const poison = answers[3].id;
    let calls = 0;
    const llm = { call: async ({ user }) => {
      calls++;
      const ids = [...user.matchAll(/^<(\d+)> \[/gmu)].map((m) => m[1]);
      if (ids.includes(poison)) throw new SyntaxError('Unterminated string in JSON');
      return { items: ids.map((id) => { const m = manualById.get(id); return { id, stance: m.stance, reason: m.reason, gist: m.gist ?? '测试用的观点概括', quote: m.quote.slice(0, 40), confidence: 'high' }; }) };
    } };
    const out = await labelAnswers(llm, { title: def.title, stances: def.stances, reasons: def.reasons, guide: '' }, answers);
    assert.equal(out.samples.length, 9, `应救回 9 条，实际 ${out.samples.length}`);
    assert.deepEqual(out.excluded.map((e) => e.id), [poison]);
    console.log(`✓ 一批里有一条坏的：拆半重试救回 9 条（共 ${calls} 次调用）`);
  }

  // 5f. 多条知乎凭证：新任务用剩余额度最多的一条；读满了换下一条；凭证失效或额度用完时自动换一条重试
  {
    assert.deepEqual(zhihuSecrets({ ZHIHU_ACCESS_SECRETS: ' k1, k2\nk3 ,k1 ' }), ['k1', 'k2', 'k3']);
    assert.deepEqual(zhihuSecrets({ ZHIHU_ACCESS_SECRET: 'only' }), ['only']);
    assert.deepEqual(zhihuSecrets({}), []);
    const keys = zhihuKeys({ secrets: ['k1', 'k2', 'k3'], path: join(dir, 'keys.json'), perKeyDaily: 3 });
    assert.equal(keys.pagesLeft(), 9);
    for (let i = 0; i < 3; i++) keys.quota.take(); // 第 1 条读满
    assert.equal(keys.active(), 0);
    keys.quota.take(); // 第 1 条没额度了 → 自动换
    assert.notEqual(keys.active(), 0);
    assert.equal(keys.pagesLeft(), 5);
    keys.pick();
    assert.equal(keys.secret(), 'k3', '新任务换到剩余最多的那条');
    // 调用时碰到「凭证无效」「额度用完」：换下一条重试
    const seen = [];
    const cli = zhihuCli(null, { gapMs: 0, keys, exec: async (secret) => {
      seen.push(secret);
      return secret === 'k3' ? { code: 20001, data: null, message: 'Authorization failed' } : secret === 'k2' ? { code: 30001, data: null } : { code: 0, data: { Items: [] } };
    } });
    assert.equal((await cli(['search', 'zhihu'])).code, 0);
    assert.deepEqual(seen, ['k3', 'k2', 'k1'], '依次换到能用的那条');
    assert.equal(keys.secret(), 'k1');
    assert.deepEqual(keys.status().map((k) => k.paused), [false, true, true]);
    assert.equal((await cli(['search', 'zhihu'])).code, 0);
    assert.equal(seen.length, 4, '停用的凭证不再去试');
    // 全都不能用：把最后一次失败交回去，额度也没了
    const dead = zhihuKeys({ secrets: ['a', 'b'], perKeyDaily: 2 });
    const cli2 = zhihuCli(null, { gapMs: 0, keys: dead, exec: async () => ({ code: 20001, data: null, message: 'Authorization failed' }) });
    assert.equal((await cli2(['quota'])).code, 20001);
    assert.equal(dead.pagesLeft(), 0);
    assert.throws(() => dead.quota.take(), /额度用完了/u);
    // 日额度计数：记满报错，可以退回
    const site = dailyQuota(join(dir, 'site.json'), 2, '今天全站的生成名额用完了');
    site.take(); site.take();
    assert.throws(() => site.take(), /全站/u);
    site.refund();
    assert.equal(site.remaining(), 1);
    console.log('✓ 多条知乎凭证：按剩余额度挑、读满换下一条、失效或限流时换一条重试、全不能用时报错；日额度可退回');
  }

  // 6. 搜索正文里的高亮标签要去掉
  assert.equal(plainText('程序员<em>35岁</em> &amp; 转型'), '程序员35岁 & 转型');
  assert.equal(cleanTitle('为什么现在的年轻人不想结婚？ - 知乎'), '为什么现在的年轻人不想结婚？');
  assert.equal(cleanTitle('(3 封私信) 程序员 35 岁 - 知乎'), '程序员 35 岁');
  assert.equal(cleanTitle('知乎上有哪些好问题？'), '知乎上有哪些好问题？');
  console.log('✓ 去掉搜索高亮标签；标题去掉「 - 知乎」后缀和私信数前缀');

  console.log('全部通过');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
