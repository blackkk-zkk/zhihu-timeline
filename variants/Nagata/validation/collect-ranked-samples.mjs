import { appendFileSync, readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const fill = process.argv.includes('--fill-coverage');
const output = new URL(fill ? './bulk-dated-search.local.ndjson' : './d1-ranked-search.local.ndjson', import.meta.url);
const cases = [
  ['570189639', 2022, [
    '如何评价 OpenAI 的超级对话模型 ChatGPT',
    'ChatGPT 体验 写作 编程 事实错误',
  ]],
  ['19592298', 2011, [
    '现在的人真的会逃离北上广转投二三线城市工作吗 他们现在过得怎么样',
    '逃离北上广 转投二三线 回老家 收入 工作',
  ]],
  ['390115434', 2020, [
    '怎样通俗易懂地解释内卷是什么意思',
    '内卷 例子 加班 竞争 资源分配',
  ]],
];

const yearStart = year => Date.UTC(year, 0, 1) / 1000 - 8 * 3600;
const annualSort = (year, direction = 'none') => `CreateTime:${direction}:(${yearStart(year)},${yearStart(year + 1) - 1})`;
const secret = process.argv.includes('--secret-stdin')
  ? readFileSync(0, 'utf8').trim()
  : process.env.ZHIHU_ACCESS_SECRET;
if (!secret) throw new Error('Set ZHIHU_ACCESS_SECRET or use --secret-stdin.');

async function search(questionId, query, year, sortBy, probe = false) {
  const url = new URL('https://developer.zhihu.com/api/v1/content/zhihu_search');
  url.search = new URLSearchParams({ Query: query, Count: '10', SortBy: sortBy });
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${secret}`,
      'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
      'Content-Type': 'application/json',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  const body = response.ok ? await response.json() : {};
  const items = body.Code === 0 && Array.isArray(body.Data?.Items) ? body.Data.Items : [];
  const rows = [];
  for (const item of items) {
    const [, qid, id] = /^https:\/\/www\.zhihu\.com\/question\/(\d+)\/answer\/(\d+)(?:[/?#]|$)/u.exec(item.Url ?? '') ?? [];
    if (qid !== questionId || !Number.isSafeInteger(item.CreateTime) || item.CreateTime <= 0) continue;
    rows.push({
      questionId, id, createdAt: item.CreateTime,
      editedAt: Number.isSafeInteger(item.EditTime) && item.EditTime > 0 ? item.EditTime : null,
      voteup: Number.isSafeInteger(item.VoteUpCount) && item.VoteUpCount >= 0 ? item.VoteUpCount : null,
      excerpt: String(item.ContentText ?? '').slice(0, 1800),
    });
  }
  const dated = rows.filter(row => row.createdAt >= yearStart(year) && row.createdAt < yearStart(year + 1));
  // Only compact diagnostics leave this local capture. The raw search results stay local.
  const diagnostics = {
    questionId, year, query, sortBy, probe, http: response.status, code: body.Code ?? null,
    returned: items.length, sameQuestion: rows.length, inYear: dated.length,
    sortedVotes: items.every((item, index) => index === 0 || items[index - 1].VoteUpCount >= item.VoteUpCount),
    sameQuestionVotes: rows.map(row => row.voteup),
  };
  appendFileSync(output, JSON.stringify({ ...diagnostics, rows: probe ? rows : dated }) + '\n', 'utf8');
  console.log(JSON.stringify(diagnostics));
  if (response.status === 401 || response.status === 403) throw new Error('Access denied by search API.');
}

const requests = [];
if (process.argv.includes('--probe')) {
  const [questionId, , [query]] = cases[0];
  const year = 2022;
  const range = `CreateTime:none:(${yearStart(year)},${yearStart(year + 1) - 1})`;
  requests.push(...[range, 'VoteUpCount:desc', range + ',VoteUpCount:desc', range + ';VoteUpCount:desc']
    .map(sortBy => [questionId, query, year, sortBy, true]));
}

const thisYear = new Date(Date.now() + 8 * 3600 * 1000).getUTCFullYear();
const priority = [2019, 2020, 2021, 2022, 2024, 2025, 2026];
const years = [...new Set([...priority, ...Array.from({ length: thisYear - 2011 + 1 }, (_, i) => 2011 + i)])];
if (fill) {
  const needsCoverage = [
    ['19592298', [2024, 2025, 2026], [
      '逃离北上广 二线城市 离职 房租 通勤 回老家',
      '逃离北上广 上海 深圳 广州 回家 过得怎么样',
      '逃离北上广 转投二三线 一线城市 工作 生活 待遇',
      '现在的人真的会逃离北上广 现在过得怎么样',
      '北上广 打工人 回老家 二线城市 工作 人脉 房价',
    ]],
    ['390115434', [2026], [
      '内卷到底是什么意思 怎么通俗解释 看电影 加班',
      '怎样通俗易懂地解释内卷 内卷 产业 竞争',
      '内卷 例子 内耗 努力 收入 996',
      '内卷 劳动 工时 竞争 资源 意思',
    ]],
    ['19592298', [2019, 2020, 2021, 2022], [
      '逃离北上广 返乡工作 生活如何',
      '现在的人真的会逃离北上广转投二三线城市工作',
    ]],
    ['19592298', [2011, 2012, 2013, 2015], [
      '北上广转投二三线 上海 北京 留下来 回老家 生活',
      '逃离北上广 在一线城市工作 转投二线 现在过得怎么样',
    ]],
  ];
  for (const [questionId, targets, queries] of needsCoverage) {
    for (const [index, query] of queries.entries()) {
      for (const year of targets.filter(year => year <= thisYear)) {
        requests.push([questionId, query, year, annualSort(year, index % 2 === 0 ? 'none' : 'desc')]);
      }
    }
  }
} else {
  for (const year of years) {
    if (year > thisYear) continue;
    for (const [questionId, firstYear, queries] of cases) {
      if (year < firstYear) continue;
      for (const [index, query] of queries.entries()) {
        // The official search accepts one sort/filter field. Rank only the exact matches locally.
        requests.push([questionId, query, year, annualSort(year, index === 0 ? 'none' : 'desc')]);
      }
    }
  }
}

for (const request of requests) {
  try {
    await search(...request);
  } catch (error) {
    if (error.message === 'Access denied by search API.') throw error;
    console.error(JSON.stringify({ questionId: request[0], year: request[2], error: 'Request failed' }));
  }
  await delay(3200);
}
