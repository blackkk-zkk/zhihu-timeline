import { execFile } from 'node:child_process';
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { answerIds, ndjson, questions } from './collect-galaxy.mjs';

const [captureDir, seedFile, ...limits] = process.argv.slice(2);
const cli = process.env.D6_ZHIHU_CLI;
if (!cli || !captureDir || !seedFile || limits.length !== 2) throw new Error('Set D6_ZHIHU_CLI and pass CAPTURES SEED PRIORITY_LIMIT OTHER_LIMIT.');
const seed = JSON.parse(readFileSync(seedFile, 'utf8'));
const pages = ['d5-pages.local.ndjson', 'd6-pages.local.ndjson']
  .flatMap(file => ndjson(join(captureDir, file))).filter(p => p.code === 0);
const searched = new Set(readdirSync(captureDir)
  .filter(name => /^(d5-(search|enrich-(priority|others))|d6-search-(priority|others))\.local\.ndjson$/u.test(name))
  .flatMap(name => ndjson(join(captureDir, name))).map(row => `${row.questionId}/${row.query}`));
const run = promisify(execFile);

function phrases(text) {
  const segments = text.split(/[。！？\r\n；;]/u).map(part => part.trim())
    .filter(part => /\p{Script=Han}{7}/u.test(part) && [...part].length >= 23
      && !/[<>@]|https?:|微信|私信|手机号|攻击路径|渗透|引爆/u.test(part));
  return segments.slice(0, 4).map(part => [...part].slice(0, 26).join(''));
}
function queue(isPriority) {
  const groups = [];
  for (const q of questions.filter(q => Boolean(q.priority || q.topicId) === isPriority)) {
    const prior = new Map(seed[q.id].map(row => [row.id, row]));
    const unanswered = new Map();
    const candidates = new Map(pages.filter(p => p.questionId === q.id).flatMap(p => p.rows).map(row => [row.id, row]));
    for (const row of candidates.values()) {
      const known = prior.get(row.id);
      if (known?.voteup !== null && known?.voteup !== undefined && known?.createdAt) continue;
      const query = phrases(row.text).find(value => !searched.has(`${q.id}/${value}`));
      if (!query) continue;
      const year = known?.year ?? 'unknown';
      const items = unanswered.get(year) ?? [];
      items.push({ q, targetId: row.id, query });
      unanswered.set(year, items);
    }
    for (const items of unanswered.values()) groups.push(items.slice(0, isPriority ? 4 : 2));
  }
  const depth = Math.max(0, ...groups.map(g => g.length));
  const jobs = Array.from({ length: depth }, (_, i) => groups.map(items => items[i]).filter(Boolean)).flat();
  return jobs;
}
async function request(query) {
  await delay(380);
  try {
    const result = await run(cli, ['search', 'zhihu', '--query', query, '--count', '10', '--timeout', '12s'],
      { encoding: 'utf8', timeout: 15000, windowsHide: true });
    return JSON.parse(result.stdout);
  } catch (error) {
    try { return JSON.parse(error.stdout); } catch { return { Code: null }; }
  }
}
const int = value => Number.isSafeInteger(value) && value >= 0;
for (const [i, stage] of ['priority', 'others'].entries()) {
  const limit = Number(limits[i]);
  const file = join(captureDir, `d6-search-${stage}.local.ndjson`);
  let spent = 0;
  let matched = 0;
  for (const { q, targetId, query } of queue(stage === 'priority')) {
    if (spent >= limit) break;
    const key = `${q.id}/${query}`;
    if (searched.has(key)) continue;
    searched.add(key);
    const response = await request(query);
    spent++;
    const rows = (Array.isArray(response.Data?.Items) ? response.Data.Items : []).flatMap(item => {
      const ids = answerIds(item.Url);
      if (!ids || !int(item.CreateTime) || item.CreateTime === 0) return [];
      return [{ questionId: ids[0], id: ids[1], createdAt: item.CreateTime,
        ...(ids[0] === q.id ? { editedAt: int(item.EditTime) && item.EditTime !== 0 ? item.EditTime : null,
          voteup: int(item.VoteUpCount) ? item.VoteUpCount : null,
          text: String(item.ContentText ?? '') } : {}) }];
    });
    if (rows.some(row => row.id === targetId && row.questionId === q.id)) matched++;
    appendFileSync(file, JSON.stringify({ questionId: q.id, targetId, query, code: response.Code ?? null,
      fetchedAt: new Date().toISOString(), rows }) + '\n', 'utf8');
    if (spent % 25 === 0) console.log(`${stage}: ${spent} requests, ${matched} target matches`);
    if ([20001, 30001, 30002, 30003].includes(response.Code)) {
      console.log(`${stage}: stopped at code ${response.Code}`);
      process.exit(0);
    }
  }
  console.log(`${stage}: completed ${spent} requests, ${matched} target matches`);
}
