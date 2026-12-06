import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const definitions = [
  ['tech', '552629698', '都说计算机今年炸了，究竟炸到什么程度呢？', '2022-09-09', '计算机 今年炸了 究竟炸到什么程度', 1],
  ['tech', '22937279', '程序员工作只能做到 35 岁吗？之后的路是怎么走的呢？', '2014-03-05', '程序员只能做到35岁吗 之后的路', 1],
  ['tech', '39813913', '程序员到底有多累、多辛苦？', '2016-01-25', '程序员到底有多累多辛苦'],
  ['tech', '41328565', '上了年纪的大多数程序员都转行了吗？', '2016-03-13', '上了年纪 大多数程序员 转行'],
  ['tech', '20448124', '为什么中国的程序员总被称为「码农」？', '2012-08-28', '为什么中国的程序员总被称为码农'],
  ['tech', '20267751', '国内的程序员（软件工程师）这一职业，是吃青春饭的吗？', '2012-05-30', '国内的程序员 软件工程师 吃青春饭'],
  ['education', '266720591', '自学计算机该先从什么开始？入门推荐学什么语言？', '2018-02-05', '自学计算机该先从什么开始 入门推荐学什么语言'],
  ['education', '27368268', '计算机专业大学生应该在大学四年踏实学哪些东西？', '2015-01-02', '计算机专业大学生 大学四年踏实学哪些东西'],
  ['education', '29815293', '复读生是否对应届生不公平，是否该对复读生采取限制措施？', '2015-04-23', '复读生是否对应届生不公平 限制措施'],
  ['education', '31645327', '读博士有多苦？', '2015-06-26', '读博士有多苦'],
  ['housing', '20887105', '中国的房价为什么这么高？', '2013-03-26', '中国的房价为什么这么高', 1],
  ['housing', '650822684', '房价一直在降，现在该不该买房？', '2024-03-30', '房价一直在降 现在该不该买房', 2],
  ['housing', '22614212', '为什么很多年轻人都愿意到京沪穗深打拼？', '2014-01-27', '年轻人愿意到京沪穗深打拼'],
  ['work', '50587609', '国内为什么开始盛行 996 工作制？', '2016-09-12', '国内为什么开始盛行996工作制'],
  ['work', '21104354', '体制内 3000，体制外 15000，你怎么选？', '2013-05-24', '体制内3000 体制外15000怎么选'],
  ['work', '39997502', '为什么很多人辛劳一生，仍然生活在社会底层？', '2016-01-30', '为什么很多人辛劳一生 仍然生活在社会底层'],
  ['work', '24114362', '年收入一万元上下的人都是怎么过日子的？', '2014-06-11', '年收入一万元上下 怎么过日子'],
  ['work', '309174181', '家里很穷是一种怎样的体验？', '2019-01-15', '家里很穷是一种怎样的体验'],
  ['work', '21809313', '年收入 100 万在目前中国属于什么水平？', '2013-10-14', '年收入100万 目前中国属于什么水平'],
  ['family', '318826444', '为什么现在越来越多的年轻人不想结婚？', '2019-04-04', '为什么现在越来越多的年轻人不想结婚', 2],
  ['family', '53584697', '该不该问男方要 100 万彩礼？', '2016-12-13', '该不该问男方要100万彩礼', 1],
  ['family', '20799658', '为什么有「剩女问题」？为什么许多优秀的中国女性，还找不到对象？', '2013-02-24', '剩女问题 优秀的中国女性找不到对象'],
  ['memory', '28247984', '你是什么时候感觉到「中国强大了」？', '2015-02-18', '你是什么时候感觉到中国强大了'],
  ['tech', '570189639', '如何评价 OpenAI 的超级对话模型 ChatGPT？', '2022-12-01', '如何评价 OpenAI 的超级对话模型 ChatGPT', 0, 'chatgpt'],
  ['housing', '19592298', '现在的人真的会逃离「北上广」转投二三线城市工作吗？他们现在过得怎么样？', null, '逃离北上广转投二三线城市工作 他们现在过得怎么样', 0, 'leaving-megacities'],
  ['work', '390115434', '怎样通俗易懂地解释内卷是什么意思？', null, '怎样通俗易懂地解释内卷是什么意思', 0, 'involution'],
];
export const questions = definitions.map(([category, id, title, createdAt, query, priority = 0, topicId]) => ({ category, id, title, createdAt, query, priority, topicId }));

const validDate = value => Number.isSafeInteger(value) && value > 0 ? value : null;
const voteCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
export const questionUrl = id => `https://www.zhihu.com/question/${id}`;
export const answerIds = url => /^https:\/\/www\.zhihu\.com\/question\/(\d+)\/answer\/(\d+)(?:[/?#]|$)/u.exec(url ?? '')?.slice(1);
export const yearInChina = seconds => new Date((seconds + 28800) * 1000).getUTCFullYear();

export function ndjson(path) {
  return existsSync(path) ? readFileSync(path, 'utf8').split(/\r?\n/u).filter(Boolean).map(JSON.parse) : [];
}

async function collect(mode, path, newRequestLimit, cliPath) {
  const run = promisify(execFile);
  const ordered = [...questions].sort((a, b) => Number(Boolean(b.priority)) - Number(Boolean(a.priority)));
  const existing = ndjson(path);
  let requests = 0;
  async function request(args) {
    requests++;
    await delay(240);
    let data;
    try {
      const result = await run(cliPath, [...args, '--timeout', '12s'], { encoding: 'utf8', maxBuffer: 5_000_000, timeout: 15000, windowsHide: true });
      data = JSON.parse(result.stdout);
    } catch (error) {
      // Failed CLI results can have a JSON object on stdout. Persist only the status code.
      try { data = JSON.parse(error.stdout); } catch { return { code: null }; }
    }
    return { code: data.Code, data: data.Data };
  }
  function save(row) {
    appendFileSync(path, `${JSON.stringify(row)}\n`, 'utf8');
    existing.push(row);
    if (requests % 15 === 0) console.log(`${mode}: ${requests} requests, ${existing.length} saved responses`);
  }
  if (mode === 'page' || mode === 'repair') {
    for (let round = 0; round < 20 && requests < newRequestLimit; round++) {
      let advanced = false;
      for (const q of ordered) {
        if (requests >= newRequestLimit) break;
        const attempts = existing.filter(row => row.questionId === q.id);
        const latest = attempts.at(-1);
        const prior = attempts.filter(row => row.code === 0);
        if (prior.at(-1)?.isEnd || latest?.code === 10001) continue;
        const recoverable = latest && [null, 90001].includes(latest.code);
        if (mode === 'repair' ? round > 0 || !recoverable : prior.length !== round || attempts.length !== prior.length) continue;
        const offset = prior.length ? prior.at(-1).nextOffset : 0;
        if (!Number.isSafeInteger(offset) || offset < 0 || prior.some(row => row.offset === offset)) continue;
        const { code, data } = await request(['question', 'answers', '--question-url', questionUrl(q.id), '--limit', '50', '--offset', String(offset)]);
        const page = data?.Paging;
        const rows = (Array.isArray(data?.Items) ? data.Items : []).flatMap(item => {
          const ids = answerIds(item.Url);
          if (!ids || ids[0] !== q.id) return [];
          return [{ id: ids[1], text: String(item.Summary ?? '') }];
        });
        save({ questionId: q.id, fetchedAt: new Date().toISOString(), offset, code, isEnd: page?.IsEnd ?? null,
          nextOffset: validDate(page?.NextOffset), total: voteCount(page?.Totals), rows });
        advanced = true;
        if ([20001, 30001, 30002, 30003].includes(code)) return console.log(`${mode} stopped at platform code ${code}`);
      }
      if (!advanced) break;
    }
  } else if (['search', 'seed', 'enrich-priority', 'enrich-others'].includes(mode)) {
    const currentYear = yearInChina(Date.now() / 1000);
    const jobs = mode.startsWith('enrich-') ? enrichmentJobs(ordered, mode) : ordered.map(q => [q, q.query]);
    if (mode === 'search') {
      jobs.push(...ordered.filter(q => q.title !== q.query).map(q => [q, q.title]));
      for (const group of [ordered.filter(q => q.priority), ordered.filter(q => !q.priority && !q.topicId)]) {
        for (let year = currentYear; year >= 2011; year--) for (const q of group) {
          if (year >= Number(q.createdAt.slice(0, 4))) jobs.push([q, `${q.query} ${year}年`]);
        }
      }
    }
    const done = new Set(existing.filter(row => row.code !== null).map(row => `${row.questionId}/${row.query}`));
    for (const [q, query] of jobs) {
      if (requests >= newRequestLimit) break;
      const key = `${q.id}/${query}`;
      if (done.has(key)) continue;
      const { code, data } = await request(['search', 'zhihu', '--query', query, '--count', '10']);
      const rows = (Array.isArray(data?.Items) ? data.Items : []).flatMap(item => {
        const ids = answerIds(item.Url);
        const createdAt = validDate(item.CreateTime);
        if (!ids || !createdAt) return [];
        const same = ids[0] === q.id;
        return [{ questionId: ids[0], id: ids[1], createdAt,
          ...(same ? { editedAt: validDate(item.EditTime), voteup: voteCount(item.VoteUpCount),
            text: String(item.ContentText ?? '') } : {}) }];
      });
      done.add(key);
      save({ questionId: q.id, fetchedAt: new Date().toISOString(), query, code, rows });
      if ([20001, 30001, 30002, 30003].includes(code)) return console.log(`${mode} stopped at platform code ${code}`);
    }
  } else throw new Error('Mode must be page, repair, seed, search, enrich-priority, or enrich-others.');
  console.log(`${mode}: ${requests} requests completed`);
}

function enrichmentJobs(ordered, mode) {
  const seedPath = process.env.D5_SAMPLE_SEED;
  if (!seedPath) throw new Error('Set D5_SAMPLE_SEED to the initial galaxy-samples.json.');
  const seed = JSON.parse(readFileSync(seedPath, 'utf8')).questions;
  const pageRows = ndjson(process.env.D5_PAGE_CAPTURE ?? 'validation/d5-pages.local.ndjson');
  const priority = mode === 'enrich-priority';
  const groups = [];
  for (const q of ordered.filter(q => !q.topicId && Boolean(q.priority) === priority)) {
    const order = pageRows.filter(r => r.questionId === q.id && r.code === 0).flatMap(r => r.rows);
    const years = Object.values(seed[q.id].years);
    for (const year of years) {
      const awaiting = new Set(year.samples.filter(r => r.voteup === null).map(r => r.id));
      const queries = order.filter(r => awaiting.has(r.id)).flatMap(({ text }) => {
        const sentence = text.split(/[。！？\r\n]/u).map(s => s.trim())
          .find(s => s.length >= 20 && /[\p{Script=Han}]{8}/u.test(s) && !/[<>@]|https?:|微信|私信/u.test(s));
        return sentence ? [[q, [...sentence].slice(0, 25).join('')]] : [];
      });
      groups.push(queries.slice(0, priority ? 5 : 2));
    }
  }
  const jobCount = Math.max(0, ...groups.map(g => g.length));
  return Array.from({length: jobCount}, (_, i) => groups.map(group => group[i]).filter(Boolean)).flat();
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const [mode, path, limit] = process.argv.slice(2);
  const cli = process.env.D5_ZHIHU_CLI;
  if (!cli || !path || !(Number(limit) > 0)) throw new Error('Set D5_ZHIHU_CLI and pass mode, local output path, and request budget.');
  await collect(mode, path, Number(limit), cli);
}
