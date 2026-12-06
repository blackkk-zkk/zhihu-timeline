import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { casebook } from '../server/data/cases.mjs';

const file = name => new URL(name, import.meta.url);
const json = name => JSON.parse(readFileSync(file(name), 'utf8'));
const ndjson = name => readFileSync(file(name), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
const optionalRows = name => existsSync(file(name)) ? ndjson(name) : [];
const yearInChina = seconds => new Date((seconds + 28800) * 1000).getUTCFullYear();
const isClockId = id => id.length >= 18;
const idTime = id => Number(((BigInt(id) >> 22n) + 1292780000000n) / 1000n);
const byId = (left, right) => left.number < right.number ? -1 : left.number > right.number ? 1 : 0;
const yearCap = 50;

// Additional short summaries reviewed for the years with sparse coverage.
const reviewedSummaries = new Map([
  ['2021172791005724893', ['leave', 'living', '这些年，离开北上广或者回到二三线，逐渐变成有些标签化、情绪化的空泛叙事']],
  ['2035688888333751902', ['structure', 'meaning', 'in-是向里，向里卷，也就是内卷。']],
  ['2094541384564859313', ['competition', 'strategies', '第二个人一看你抓了二十，也抓二十。']],
  ['2101253306140119144', ['competition', 'strategies', '觉得自己班再差也不能比隔壁班差，遂要求我们早上6点45分前必须到校。']],
  ['2090884894679421290', ['structure', 'allocation', '附近草不够，主人就得赶着羊群出去找。']],
  ['2104227535412372337', ['structure', 'allocation', '所有人都鼻青脸肿，但是拿到的蛋糕没有变多']],
]);

const rules = {
  '570189639': [
    ['reliability', 'errors', /幻觉|事实.{0,3}(错误|核对)|常识错误|答错|逻辑错误|准确率|错误答案|可靠性|不正确|实测|评测|测评|局限|胡说|瞎编|语法错误/gu],
    ['capability', 'training', /强化学习|RLHF|预训练|微调|人类反馈|数据训练|语言模型|生成式模型/giu],
    ['capability', 'search', /写代码|编程助手|编程任务|续写|创作|翻译|搜索|写作|多轮对话|生成.{0,5}文字|整理资料|写.{0,3}报告|对话能力|图像|做题/gu],
    ['conditions', 'integration', /企业(级|版|市场|客户|应用|采用)|部署|合规|隐私|API|集成|开源|生态|访问权限/giu],
    ['conditions', 'business', /定价|订阅|商业化|商业模式|收费|营收|估值|采购成本|广告收入/gu],
  ],
  '19592298': [
    ['tradeoff', 'living', /生活成本|房价|房租|房子|贷款|买房|生活质量|生活节奏|居住|安家|物价|租房/gu],
    ['tradeoff', 'income', /工资|薪资|月薪|年薪|收入|挣钱|赚钱|存款/gu],
    ['tradeoff', 'industry', /工作机会|职场|岗位|行业|创业|就业|升职|事业|找工作|产业|企业/gu],
    ['tradeoff', 'ties', /父母|家人|亲人|孩子|朋友|人脉|归属|结婚|亲友|关系|家庭/gu],
    ['tradeoff', 'transit', /交通|通勤|地铁|上下班|开车|公交/gu],
  ],
  '390115434': [
    ['competition', 'strategies', /竞争|囚徒困境|抢占|比拼|别人都|互相|同学|跟风|排队|涨价|差异化/gu],
    ['labor', 'work', /加班|工作量|工时|劳动强度|劳动时间|薪资|工资|报酬|劳动者|996|007|绩效/gu],
    ['structure', 'allocation', /资源|分配|总量|产出|生产率|人口|供给|需求|社会结构|利益|做大蛋糕|岗位有限/gu],
    ['structure', 'meaning', /人类学|社会学|学术|含义|定义|本意|词源|吉尔茨|停滞|精耕细作|概念|农业内卷/gu],
  ],
};

function classify(questionId, excerpt) {
  const text = excerpt.replace(/\s+/gu, ' ').trim();
  if (text.length < 48) return null;
  const matches = rules[questionId].map(([stance, reason, pattern]) => {
    const found = [...text.matchAll(pattern)];
    return { stance, reason, score: new Set(found.map(item => item[0])).size, index: found[0]?.index };
  });
  const choice = matches.sort((left, right) => right.score - left.score)[0];
  if (choice.score < 1) return null;
  const left = Math.max(0, choice.index - 22);
  const right = Math.min(text.length, left + 108);
  const quote = (left ? '…' : '') + text.slice(left, right).trim() + (right < text.length ? '…' : '');
  const stance = questionId === '19592298' ? cityStance(text) : choice.stance;
  return { stance, reason: choice.reason, quote, sourceKind: 'summary' };
}

function cityStance(text) {
  const stay = /不建议.{0,5}(离开|逃离|回去)|建议.{0,8}(留下|留在北上广)|还是.{0,6}(留在一线|北上广好)/u.test(text);
  const leave = /建议.{0,5}(回老家|离开北上广|离开一线)|离开.{0,5}(明智|正确的选择)|后悔没有早点.{0,5}(离开|回来)/u.test(text);
  if (stay === leave) return 'tradeoff';
  return stay ? 'stay' : 'leave';
}

function previousYearWindow(ordered, number) {
  const upper = ordered.findIndex(anchor => anchor.number > number);
  if (upper <= 0) return undefined;
  const earlier = ordered[upper - 1];
  const later = ordered[upper];
  if (earlier.year !== later.year) return undefined;
  return earlier.year;
}

const dated = [
  ...json('time-machine-case-research.local.json').items,
  ...ndjson('time-machine-case-expansion.local.ndjson'),
  ...ndjson('time-machine-case-enlargement.local.ndjson'),
  ...optionalRows('d1-ranked-search.local.ndjson').flatMap(request => request.rows),
  ...optionalRows('bulk-dated-search.local.ndjson').flatMap(request => request.rows),
];
const calibration = json('search-sample-2026-12-02.local.json').rows.map(row => ({
  id: row.answer_id, createdAt: row.created_at,
}));
const unique = new Map();
for (const row of [...calibration, ...dated]) {
  if (!/^\d+$/u.test(row.id) || !Number.isSafeInteger(row.createdAt) || row.createdAt <= 0) continue;
  assert(!unique.has(row.id) || unique.get(row.id).createdAt === row.createdAt, `发布时间冲突 ${row.id}`);
  unique.set(row.id, { ...row, number: BigInt(row.id), year: yearInChina(row.createdAt) });
}
const byNumber = [...unique.values()].sort(byId);
const long = byNumber.filter(row => isClockId(row.id));
const longYearMatches = long.filter(row => yearInChina(idTime(row.id)) === row.year).length;
const longExactMatches = long.filter(row => idTime(row.id) === row.createdAt).length;
const maxClockError = Math.max(...long.map(row => Math.abs(idTime(row.id) - row.createdAt)));
assert(long.length >= 30 && longYearMatches === long.length && longExactMatches / long.length > 0.95);

const legacy = byNumber.filter(row => !isClockId(row.id));
assert(legacy.every((row, index) => !index || row.createdAt >= legacy[index - 1].createdAt));
const holdouts = legacy.map((row, index) => previousYearWindow(legacy.filter((_, i) => i !== index), row.number));
assert(holdouts.every((year, index) => !year || year === legacy[index].year));
console.log({ long: long.length, longYearMatches, longExactMatches, maxClockError, legacy: legacy.length, legacyHoldouts: holdouts.filter(Boolean).length });

function publishYear(row) {
  const recorded = unique.get(row.id);
  if (recorded) return { year: recorded.year, createdAt: recorded.createdAt, dateSource: 'created' };
  if (isClockId(row.id)) {
    const time = idTime(row.id);
    if (time * 1000 > Date.now()) return undefined;
    return { year: yearInChina(time), dateSource: 'estimated' };
  }
  const year = previousYearWindow(legacy, BigInt(row.id));
  return year ? { year, dateSource: 'estimated' } : undefined;
}

const pages = [
  ...ndjson('time-machine-answer-pages.local.ndjson'),
  ...optionalRows('bulk-answer-pages.local.ndjson'),
];
const rankedData = existsSync(file('d1-expanded-samples.local.json'))
  ? json('d1-expanded-samples.local.json') : { samples: {}, curatedMetadata: {} };
const baseline = json('../server/data/expanded-samples.json');
const extra = Object.fromEntries(casebook.map(c => {
  const used = new Set(c.answers.map(row => row.id));
  const existingCounts = Object.groupBy(c.answers, row => yearInChina(row.createdAt));
  const seenText = new Set();
  const candidates = [];
  const keep = (entry, priority) => {
    if (used.has(entry.id)) return;
    used.add(entry.id);
    seenText.add(entry.quote);
    candidates.push({ ...entry, priority });
  };
  for (const row of rankedData.samples[c.id] ?? []) keep(row, 0);
  for (const row of baseline.samples[c.id] ?? []) {
    const actual = unique.get(row.id);
    if (!actual || actual.year === row.year) {
      keep({
        ...row,
        ...(actual ? {
          createdAt: actual.createdAt, dateSource: 'created',
          editedAt: actual.editedAt ?? row.editedAt,
          voteup: actual.voteup ?? row.voteup,
        } : {}),
      }, 1);
    }
  }
  for (const row of [...dated.toReversed(), ...pages]) {
    if (row.questionId !== c.questionId || used.has(row.id) || !/^\d+$/u.test(row.id)) continue;
    const published = publishYear(row);
    if (!published || published.year < c.periods[0][0] || published.year > c.periods.at(-1)[1]) continue;
    const reviewed = reviewedSummaries.get(row.id);
    const tagged = reviewed && row.excerpt.includes(reviewed[2])
      ? { stance: reviewed[0], reason: reviewed[1], quote: reviewed[2], sourceKind: 'summary', labelConfidence: 'high' }
      : classify(c.questionId, row.excerpt);
    if (!tagged || seenText.has(tagged.quote)) continue;
    keep({
      id: row.id, ...published, ...tagged,
      voteup: Number.isSafeInteger(row.voteup) && row.voteup >= 0 ? row.voteup : undefined,
      editedAt: row.editedAt ?? undefined,
      textKind: 'excerpt', textLength: null,
    }, published.dateSource === 'created' ? 2 : 3);
  }
  const picked = Object.entries(Object.groupBy(candidates, row => row.year)).flatMap(([year, rows]) => {
    const room = Math.max(0, yearCap - (existingCounts[year]?.length ?? 0));
    const verified = rows.filter(row => row.priority === 0 || row.dateSource === 'created');
    const preserved = rows.filter(row => row.priority === 1 && row.dateSource === 'estimated');
    const inferred = rows.filter(row => row.priority === 3);
    const stable = [...verified, ...preserved].slice(0, room);
    const remaining = Math.min(inferred.length, room - stable.length);
    const spread = Array.from({ length: remaining }, (_, index) => inferred[Math.floor(index * inferred.length / remaining)]);
    return [...stable, ...spread].map(({ priority, ...row }) => row);
  });
  console.log(c.id, { candidates: candidates.length, added: picked.length, estimated: picked.filter(row => row.dateSource === 'estimated').length });
  const counts = Object.groupBy([...picked, ...c.answers.map(row => ({ year: yearInChina(row.createdAt) }))], row => row.year);
  console.log(Object.entries(counts).map(([year, rows]) => `${year}:${rows.length}`).join(' '));
  return [c.id, picked];
}));

const writeIndex = process.argv.indexOf('--write');
if (writeIndex >= 0) {
  const output = { generatedAt: new Date().toISOString(), yearCap, samples: extra, curatedMetadata: rankedData.curatedMetadata };
  const destination = process.argv[writeIndex + 1] ?? file('../server/data/expanded-samples.json');
  writeFileSync(destination, JSON.stringify(output, null, 2) + '\n');
}
