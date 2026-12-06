import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ndjson, questionUrl, questions, yearInChina } from './collect-galaxy.mjs';

const [mode, capturePath, outputPath] = process.argv.slice(2);
assert.ok(['a', 'b'].includes(mode) && capturePath && outputPath, 'Usage: assemble-galaxy.mjs a|b CAPTURES OUTPUT');
const captures = resolve(capturePath);
const out = resolve(outputPath);
const d6 = process.env.D6_INCLUDE === '1';
const pageRows = [
  ...ndjson(join(captures, 'd5-pages.local.ndjson')),
  ...(d6 ? ndjson(join(captures, 'd6-pages.local.ndjson')) : []),
];
const searchRows = [
  ...ndjson(join(captures, 'd5-search.local.ndjson')),
  ...readdirSync(captures).filter(name => /^d5-enrich-(priority|others)\.local\.ndjson$/u.test(name)
    || (d6 && /^d6-search-(priority|others)\.local\.ndjson$/u.test(name)))
    .sort().flatMap(name => ndjson(join(captures, name))),
];
searchRows.sort((a, b) => a.fetchedAt.localeCompare(b.fetchedAt));
const checkedAt = [...pageRows, ...searchRows].map(r => r.fetchedAt).sort().at(-1);
assert.ok(checkedAt, 'No D5 responses captured.');
const lastYear = yearInChina(Date.parse(checkedAt) / 1000);

const oldSearch = [
  ...ndjson(join(captures, 'd1-ranked-search.local.ndjson')).flatMap(r => r.rows),
  ...ndjson(join(captures, 'bulk-dated-search.local.ndjson')).flatMap(r => r.rows),
  ...ndjson(join(captures, 'time-machine-case-expansion.local.ndjson')),
  ...ndjson(join(captures, 'time-machine-case-enlargement.local.ndjson')),
];
const readOptional = (name, fallback) => {
  try { return JSON.parse(readFileSync(join(captures, name), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
};
oldSearch.push(...readOptional('time-machine-case-research.local.json', { items: [] }).items);
const knownQuestions = new Set(questions.map(q => q.id));
const exactById = new Map();
const conflicts = new Set();
const searchMatches = new Map();
const validTime = n => Number.isSafeInteger(n) && n > 0;
const validCount = n => Number.isSafeInteger(n) && n >= 0;
const mergeText = (a, b) => (b?.length ?? 0) > (a?.length ?? 0) ? b : a;
const timeCandidates = [
  ...readOptional('search-sample-2026-12-02.local.json', { rows: [] }).rows.map(r => ({ id: r.answer_id, createdAt: r.created_at })),
  ...oldSearch,
  ...searchRows.flatMap(r => r.rows),
];
for (const item of timeCandidates) {
  if (!/^\d+$/u.test(item.id) || !validTime(item.createdAt)) continue;
  if (exactById.has(item.id) && exactById.get(item.id) !== item.createdAt) conflicts.add(item.id);
  exactById.set(item.id, item.createdAt);
  if (!knownQuestions.has(item.questionId) || !('voteup' in item || 'excerpt' in item)) continue;
  const before = searchMatches.get(item.id);
  assert.ok(!before || before.questionId === item.questionId, `Question mismatch for ${item.id}`);
  const text = item.text ?? item.excerpt ?? '';
  searchMatches.set(item.id, { ...item, text: mergeText(before?.text, text) ?? '',
    voteup: validCount(item.voteup) ? item.voteup : before?.voteup ?? null,
    editedAt: item.editedAt ?? before?.editedAt ?? null });
}
for (const id of conflicts) { exactById.delete(id); searchMatches.delete(id); }

// Use stable ID calibration only for dating a known answer, never for inflating totals.
const idClock = id => Number(((BigInt(id) >> 22n) + 1292780000000n) / 1000n);
const clockAnchors = [...exactById].filter(([id]) => id.length >= 18);
const qualifyingClock = clockAnchors.filter(([id, time]) => Math.abs(idClock(id) - time) <= 120);
assert.ok(qualifyingClock.length >= 30 && qualifyingClock.length / clockAnchors.length > 0.92, 'Modern answer ID clock failed calibration.');
const clockFirst = Math.min(...qualifyingClock.map(([, time]) => time));
const clockLast = Math.max(...qualifyingClock.map(([, time]) => time));
const legacy = [...exactById].filter(([id]) => id.length < 18)
  .map(([id, time]) => ({ id, key: BigInt(id), time, year: yearInChina(time) }))
  .sort((a, b) => a.key < b.key ? -1 : 1);
function nearestLegacy(id) {
  const key = BigInt(id);
  let lo = 0;
  let hi = legacy.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (legacy[mid].key < key) lo = mid + 1;
    else hi = mid;
  }
  return [legacy[lo - 1], legacy[lo]];
}
const secondsPerDay = 86400;
function legacyEstimate(id, before, after) {
  if (!before || !after || before.time > after.time || after.time - before.time > 400 * secondsPerDay) return {};
  if (before.year === after.year) return { year: before.year, createdAt: null, estimated: true, anchors: [before.id, after.id] };
  const fraction = Number(BigInt(id) - before.key) / Number(after.key - before.key);
  const timestamp = before.time + fraction * (after.time - before.time);
  const uncertainty = Math.max(3 * secondsPerDay, (after.time - before.time) * 0.2);
  if (yearInChina(timestamp - uncertainty) !== yearInChina(timestamp + uncertainty)) return {};
  return { year: yearInChina(timestamp), createdAt: null, estimated: true, anchors: [before.id, after.id] };
}
const legacyHoldouts = legacy.map((anchor, i) => ({ actual: anchor.year,
  inferred: legacyEstimate(anchor.id, legacy[i - 1], legacy[i + 1]).year })).filter(row => row.inferred);
const legacyYearMatches = legacyHoldouts.filter(row => row.actual === row.inferred).length;
assert.ok(!legacyHoldouts.length || legacyYearMatches / legacyHoldouts.length >= 0.99, 'Legacy ID years failed holdout calibration.');
function dateAnswer(id) {
  if (exactById.has(id)) return { createdAt: exactById.get(id), year: yearInChina(exactById.get(id)), estimated: false, anchors: [] };
  if (conflicts.has(id)) return {};
  if (id.length >= 18) {
    const timestamp = idClock(id);
    const year = yearInChina(timestamp);
    if (timestamp < clockFirst - 30 * secondsPerDay || timestamp > Math.min(Date.parse(checkedAt) / 1000, clockLast + 30 * secondsPerDay)) return {};
    if (yearInChina(timestamp - 120) !== yearInChina(timestamp + 120)) return {};
    return { year, createdAt: null, estimated: true, anchors: ['modernClock'] };
  }
  return legacyEstimate(id, ...nearestLegacy(id));
}

const pageData = new Map();
for (const row of pageRows.filter(r => r.code === 0)) {
  const pages = pageData.get(row.questionId) ?? [];
  pages.push(row);
  pageData.set(row.questionId, pages);
}
const webMetadata = readOptional('d5-public-metadata.local.json', {});
const providedCatalog = process.env.D5_PROVIDED_CATALOG
  ? readFileSync(process.env.D5_PROVIDED_CATALOG, 'utf8') : '';
const baseline = new Map([...providedCatalog.matchAll(/^\s*\{ id: '(\d+)', ([^\r\n]+)$/gmu)].map(([, id, row]) => [id, row]));
function providedMetric(id, name) {
  const hit = new RegExp(`, ${name}: (\\d+(?:\\.\\d+)?)(?: \\* ([WY]))?(?=[, }])`, 'u').exec(baseline.get(id) ?? '');
  if (!hit) return null;
  const [, amount, unit] = hit;
  return Math.round(Number(amount) * (unit === 'W' ? 10000 : unit === 'Y' ? 100000000 : 1));
}
const originalCapturedAt = new Map(questions.map(q => [q.id, [...pageRows, ...searchRows].filter(r => r.questionId === q.id && r.code === 0).map(r => r.fetchedAt).sort().at(-1)]));

const compareVotes = (a, b) => (b.voteup ?? -1) - (a.voteup ?? -1) || Number(a.estimated) - Number(b.estimated)
  || (a.id < b.id ? -1 : 1);
const stripMarkup = text => typeof text === 'string' && !/<\/?[a-z][^>]*>/iu.test(text) ? text : '';
const suppressed = /(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|1[3-9]\d{9}|(?:WX|VX|微信|电话|加我|联系方式)\s*[:：号]?\s*[\w-]{5,}|加群|加助理|扫码|私信领取|内推码|开户链接|渗透步骤|绕过验证|绕过鉴权|注入载荷|反弹.{0,4}shell|制作炸弹|引爆装置)/iu;
const vocabulary = Object.fromEntries(Object.entries({
  552629698: '计算机 招聘 转行 编程 程序员 专业 岗位 劝退 校招 失业 找工作 就业 大厂 工科',
  22937279: '程序员 35岁 35 岁 转行 职业 退休 年龄 架构师 技术经理 年纪 技能 下岗 经验 代码',
  39813913: '程序员 加班 项目 代码 开发 需求 熬夜 996 工作时长 程序 测试 调试 上线',
  41328565: '程序员 转行 经验 年龄 技术 管理 开发 年纪 离职 岗位 职业',
  20448124: '码农 程序员 称呼 代码 程序 编程 自嘲 软件 外包',
  20267751: '青春饭 程序员 年龄 软件 编程 转行 工程师 经验 管理 技术',
  266720591: '计算机 自学 入门 编程 教程 数据结构 算法 语言 Python Java 代码',
  27368268: '大学 计算机 软件 实习 学习 项目 数据结构 算法 基础 课程 编程',
  29815293: '复读 应届 高考 公平 名额 录取 分数 重考 学校 考生',
  31645327: '博士 读博 导师 课题 毕业 科研 实验 论文 工资 经费 学术',
  20887105: '房价 买房 土地 城市 贷款 房产 房地产 开发商 供需 涨价 租金 人口 供给',
  650822684: '买房 房价 首付 按揭 房贷 降价 涨价 住房 贷款 租房 刚需 现金流 开发商',
  22614212: '北上广 京沪 一线 深圳 广州 上海 北京 打拼 城市 机会 收入 发展 职业',
  50587609: '996 加班 工作制 工时 劳动 加班费 绩效 公司 雇主 竞争 排班 下班',
  21104354: '体制 编制 国企 公务员 收入 工资 稳定 年薪 工种 机会 岗位 风险',
  39997502: '底层 努力 辛劳 阶层 收入 资源 贫穷 教育 出身 打工 机会 社会',
  24114362: '收入 一万 月薪 工资 农村 房租 消费 花费 吃饭 生活 没钱 省钱 养家',
  309174181: '贫穷 家里 父母 学费 工资 家庭 买不起 读书 农村 生活费 打工',
  21809313: '收入 一百万 年薪 工资 百万 家庭 收入分配 中产 税前 税后 职业',
  318826444: '结婚 婚姻 单身 恋爱 婚恋 配偶 家庭 生育 彩礼 育儿 对象 相亲 婚育',
  53584697: '彩礼 结婚 嫁妆 婚姻 男方 女方 婚礼 家庭 夫妻 双方 一百万 父母 领证',
  20799658: '剩女 结婚 婚姻 女性 择偶 配偶 相亲 年龄 对象 单身 伴侣 社会观念',
  28247984: '中国 国家 发展 国产 祖国 国际 经济 海外 外国 生活 变化',
}).map(([id, words]) => [id, words.split(' ')]));
function makeQuote(id, text) {
  const plain = stripMarkup(text);
  if (!plain) return null;
  const words = vocabulary[id] ?? [];
  const relevance = part => words.filter(word => part.includes(word)).length;
  const options = plain.split(/(?<=[。！？；!?;])|\r?\n/u).map(part => part.trim())
    .filter(part => [...part].length >= 16 && !suppressed.test(part) && !/https?:\/\//u.test(part))
    .sort((a, b) => relevance(b) - relevance(a) || Math.abs([...a].length - 42) - Math.abs([...b].length - 42));
  const textOption = options[0];
  if (!textOption) return null;
  const firstMatch = Math.min(Infinity, ...words.map(word => textOption.indexOf(word)).filter(index => index >= 0));
  const left = firstMatch < Infinity ? Math.max(0, [...textOption.slice(0, firstMatch)].length - 20) : 0;
  const result = [...textOption].slice(left, left + Math.min(60, [...plain.trim()].length - 1)).join('').trim();
  if ([...result].length < 16) return null;
  assert.ok(plain.includes(result) && [...result].length <= 60);
  return result;
}

const metadata = [];
const samples = {};
const originalQuestions = {};
const collectionSeed = {};
for (const q of questions) {
  const pages = pageData.get(q.id) ?? [];
  const publicData = webMetadata[q.id] ?? {};
  const datedSearch = [...searchMatches.values()].filter(r => r.questionId === q.id);
  const localAnswers = new Map();
  for (const page of pages) for (const row of page.rows) localAnswers.set(row.id, { id: row.id, text: row.text, textKind: 'answer_summary' });
  for (const row of datedSearch) {
    const before = localAnswers.get(row.id);
    const text = mergeText(before?.text, row.text) ?? '';
    localAnswers.set(row.id, { id: row.id, text, textKind: before && text === before.text ? 'answer_summary' : 'search_summary',
      voteup: row.voteup, editedAt: row.editedAt });
  }
  const sourceCount = pages.map(p => p.total).filter(validCount).at(-1);
  const answerCount = sourceCount ?? (validCount(publicData.answerCount) ? publicData.answerCount : null);
  const apiUnique = new Set(pages.flatMap(p => p.rows.map(row => row.id)));
  const paginationComplete = pages.at(-1)?.isEnd === true && pages[0]?.offset === 0
    && pages.slice(0, -1).every((p, i) => p.nextOffset === pages[i + 1].offset);
  const knownFullTotal = paginationComplete && answerCount !== null && answerCount === localAnswers.size
    && answerCount === apiUnique.size && (sourceCount !== undefined || publicData.answerCountCurrent === true);
  const observed = [...localAnswers.values()].map(row => ({ ...row, ...dateAnswer(row.id) }));
  const firstExact = observed.filter(row => validTime(row.createdAt)).sort((a, b) => a.createdAt - b.createdAt)[0]?.createdAt;
  const firstExactDay = firstExact ? new Date((firstExact + 28800) * 1000).toISOString().slice(0, 10) : null;
  const provided = q.topicId && !publicData.createdAt ? null : q.createdAt;
  const proposed = publicData.createdAt ?? provided;
  const dateConflict = /^\d{4}-\d{2}-\d{2}$/u.test(proposed ?? '') && firstExactDay && proposed > firstExactDay;
  const createdAt = dateConflict ? null : proposed;
  const firstAllowed = Number(createdAt?.slice(0, 4)) || 2011;
  const groups = new Map();
  const usedAnchors = new Set();
  let estimated = 0;
  let exact = 0;
  for (const row of observed) {
    if (!Number.isSafeInteger(row.year) || row.year < firstAllowed || row.year > lastYear) continue;
    const list = groups.get(row.year) ?? [];
    list.push(row);
    groups.set(row.year, list);
    if (row.estimated) estimated++;
    else exact++;
    for (const anchor of row.anchors) usedAnchors.add(anchor);
  }
  const years = [...groups.keys()].sort((a, b) => a - b);
  const anchorCount = usedAnchors.size - Number(usedAnchors.has('modernClock'))
    + (usedAnchors.has('modernClock') ? qualifyingClock.length : 0);
  const yearSource = knownFullTotal && exact === localAnswers.size ? 'exact' : 'estimated';
  const topVoted = observed.filter(row => validCount(row.voteup) && validTime(row.createdAt)).sort(compareVotes).slice(0, 5)
    .map(({ id, createdAt, voteup }) => ({ id, createdAt, voteup }));
  const byYear = Object.fromEntries(years.map(year => [year, groups.get(year).length]));
  if (process.env.D6_OUTPUT_SEED) {
    collectionSeed[q.id] = observed.map(row => ({ id: row.id, year: row.year ?? null, createdAt: row.createdAt ?? null, voteup: row.voteup ?? null }));
  }
  const suppliedCount = providedMetric(q.id, 'answers');
  metadata.push({
    id: q.id, title: q.title, url: questionUrl(q.id), category: q.category,
    ...(q.topicId ? { topicId: q.topicId } : {}), ...(q.priority ? { priority: q.priority } : {}),
    createdAt: createdAt ?? null, createdAtSource: createdAt ? (publicData.createdAt ? 'public_page' : 'provided') : null,
    ...(dateConflict ? { providedCreatedAt: proposed, earliestVerifiedAnswerDate: firstExactDay } : {}),
    answerCount, followerCount: publicData.followerCount ?? null, viewCount: publicData.viewCount ?? null,
    metadataSource: { answerCount: sourceCount !== undefined ? 'openapi_paging_totals' : publicData.answerCountSource ?? null,
      ...(publicData.url ? { publicPage: publicData.url, indexRecency: publicData.indexRecency ?? null } : {}) },
    ...(suppliedCount !== null ? { providedMetadata: { answerCount: suppliedCount,
      followerCount: providedMetric(q.id, 'followers'), viewCount: providedMetric(q.id, 'views'),
      scope: 'project_catalog_unverified', answerCountMinusObservedYearSum: suppliedCount - exact - estimated } } : {}),
    fetchedAt: originalCapturedAt.get(q.id) ?? checkedAt,
    answersByYear: byYear, yearSource, yearCountScope: knownFullTotal ? 'complete' : 'observed',
    anchorCount, sameQuestionDatedAnchors: datedSearch.length, topVoted, topVotedScope: 'observed_with_votes',
    yearAudit: { observedAnswers: localAnswers.size, enumeratedAnswers: apiUnique.size, successfulPages: pages.length,
      paginationComplete, exactDates: exact, estimatedDates: estimated, unplaced: localAnswers.size - exact - estimated,
      sum: exact + estimated, answerCountDelta: validCount(answerCount) ? answerCount - exact - estimated : null,
      ...(d6 ? { withVoteup: observed.filter(row => validCount(row.voteup)).length,
        withExactDateAndVoteup: observed.filter(row => validCount(row.voteup) && validTime(row.createdAt)).length } : {}) },
  });

  if (mode !== 'b') continue;
  if (q.topicId) {
    if (d6) originalQuestions[q.id] = { topicId: q.topicId, scope: 'observed',
      answers: observed.map(({ id, year, createdAt, editedAt, voteup, estimated }) => ({ id, year: year ?? null,
        createdAt: createdAt ?? null, estimated: estimated ?? null, editedAt: editedAt ?? null, voteup: voteup ?? null })) };
    continue;
  }
  const perYear = {};
  for (let year = Number(createdAt?.slice(0, 4)) || years[0] || lastYear; year <= lastYear; year++) {
    const records = (groups.get(year) ?? []).sort(compareVotes);
    const chosen = records.slice(0, 50);
    let rank = 0;
    const answerRows = chosen.map(row => {
      const isVoted = validCount(row.voteup);
      if (isVoted) rank++;
      const quote = makeQuote(q.id, row.text);
      const excerptLength = [...row.text].length;
      return { id: row.id, url: `${questionUrl(q.id)}/answer/${row.id}`, year,
        createdAt: row.createdAt ?? null, dateSource: row.estimated ? 'estimated' : 'created',
        estimated: row.estimated, editedAt: row.editedAt ?? null, voteup: row.voteup ?? null,
        textKind: excerptLength ? 'excerpt' : null, textLength: null, excerptLength,
        sourceKind: excerptLength ? 'summary' : null, excerptSource: excerptLength ? row.textKind : null, quote,
        goldCandidates: isVoted && rank <= 10 && quote && vocabulary[q.id]?.some(word => quote.includes(word)) ? [quote] : [] };
    });
    const rankVerified = yearSource === 'exact' && records.every(r => validCount(r.voteup));
    perYear[year] = { total: yearSource === 'exact' ? records.length : null, observed: records.length,
      sampleCount: answerRows.length, withVoteup: answerRows.filter(r => validCount(r.voteup)).length,
      rankScope: rankVerified ? 'site' : 'observed_with_votes', samples: answerRows };
  }
  samples[q.id] = { title: q.title, priority: q.priority, years: perYear, };
}

assert.equal(metadata.length, 28);
mkdirSync(out, { recursive: true });
if (process.env.D6_OUTPUT_SEED) writeFileSync(process.env.D6_OUTPUT_SEED, JSON.stringify(collectionSeed) + '\n');
if (mode === 'a') writeFileSync(join(out, 'galaxy-questions.json'), JSON.stringify(metadata, null, 2) + '\n');
else {
  assert.equal(Object.keys(samples).length, 25);
  writeFileSync(join(out, 'galaxy-samples.json'), JSON.stringify({ fetchedAt: checkedAt, yearCap: 50,
    rankingNote: '优先收录已取得赞同数的同题回答。只有全量及其赞同数已核验的年度才能标为全站排名。年度总数未知时为 null，observed 为本批可定位年份的样本数。',
    quoteNote: 'quote 和 goldCandidates 均为接口摘要里的逐字短摘录。', questions: samples,
    ...(d6 ? { originalQuestions } : {}) }, null, 2) + '\n');
}
console.log(JSON.stringify({ mode, questions: metadata.length, clockAnchors: qualifyingClock.length, legacyAnchors: legacy.length,
  legacyHoldouts: legacyHoldouts.length, legacyYearMatches,
  estimatedQuestions: metadata.filter(q => q.yearSource === 'estimated').length,
  topVoteCoverage: metadata.filter(q => q.topVoted.length >= 1).length,
  dated: metadata.reduce((sum, q) => sum + q.yearAudit.sum, 0),
  observed: metadata.reduce((sum, q) => sum + q.yearAudit.observedAnswers, 0) }));
