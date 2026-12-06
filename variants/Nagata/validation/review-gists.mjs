import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const base = process.env.D3_DATA_DIR
  ? pathToFileURL(resolve(process.env.D3_DATA_DIR) + '/')
  : new URL('../server/data/', import.meta.url);
const expanded = JSON.parse(readFileSync(new URL('expanded-samples.json', base), 'utf8'));
const { casebook } = await import(new URL('cases.mjs', base));
const { goldQuotes } = await import(new URL('gold-quotes.mjs', base));
const captureDir = resolve(process.env.D3_CAPTURE_DIR ?? 'validation');
const read = name => {
  const path = resolve(captureDir, name);
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
};
const ndjson = name => read(name).split(/\r?\n/u).filter(Boolean).map(JSON.parse);
const sources = new Map();
for (const row of [
  ...ndjson('time-machine-answer-pages.local.ndjson'),
  ...ndjson('bulk-answer-pages.local.ndjson'),
  ...ndjson('time-machine-case-expansion.local.ndjson'),
  ...ndjson('time-machine-case-enlargement.local.ndjson'),
  ...(JSON.parse(read('time-machine-case-research.local.json') || '{}').items ?? []),
  ...ndjson('d1-ranked-search.local.ndjson').flatMap(row => row.rows),
  ...ndjson('bulk-dated-search.local.ndjson').flatMap(row => row.rows),
  ...ndjson('d2-full-text.local.ndjson'),
]) {
  const body = row.fullText ?? row.excerpt;
  if (!body?.trim()) continue;
  const key = `${row.questionId}/${row.id}`;
  if (!sources.has(key)) sources.set(key, []);
  sources.get(key).push({ body, full: !!row.fullText });
}

const year = row => row.year ?? new Date((row.createdAt + 28800) * 1000).getUTCFullYear();
const topics = casebook.map(topic => {
  const rows = [...topic.answers, ...expanded.samples[topic.id]].map(row => {
    const available = sources.get(`${topic.questionId}/${row.id}`) ?? [];
    const ranked = [...available].sort((a,b) => Number(b.full) - Number(a.full) || b.body.length - a.body.length);
    return { row, year: year(row), source: ranked[0], available };
  }).sort((a,b) => a.year - b.year || (BigInt(a.row.id) < BigInt(b.row.id) ? -1 : 1));
  assert.equal(new Set(rows.map(x => x.row.id)).size, rows.length);
  return { ...topic, rows };
});
const compact = text => text.replace(/\s+/gu, ' ').trim();
const sha = id => createHash('sha256').update('zhihu-time-machine-d3-20261203:' + id).digest('hex');
const draw = rows => rows.map((row,i) => ({ row,i,score:sha(row.row.id) }))
  .sort((a,b) => a.score.localeCompare(b.score)).slice(0,40);
const gists = set => set.flatMap(batch => batch.trim().split('\n')).map(line => line.trim());
const decode = line => {
  if (line === '?') return { gist: '摘要不足以判断核心观点', gistConfidence: 'low' };
  return { gist: line.replace(/^~/u,''), gistConfidence: line.startsWith('~') ? 'medium' : 'high' };
};

const [operation, target, first, last] = process.argv.slice(2);
const topic = topics.find(t => t.id === target);
if (operation === 'gold') {
  const limit = Number(process.env.D3_READ_CHARS ?? 300);
  for (const [i, gold] of goldQuotes[topic.id].entries()) {
    const x = topic.rows.find(entry => entry.row.id === gold.answerId);
    assert(x, `Unknown gold answer ${gold.answerId}`);
    const text = compact(x.source?.body ?? '');
    console.log(`${i+1} ${x.year} ${x.row.id}「${compact(gold.text)}」｜${text.length <= limit ? text : text.slice(0,limit)+' … '+text.slice(-85)}`);
  }
} else if (operation === 'evidence' || operation === 'audit') {
  const limit = Number(process.env.D3_READ_CHARS ?? 380);
  const requested = operation === 'audit'
    ? draw(topic.rows)
    : process.argv.slice(4).map(n => ({ row:topic.rows[Number(n)-1],i:Number(n)-1 }));
  const decisions = operation === 'audit' ? gists((await import('./gist-review-decisions.mjs')).decisions[topic.id]) : [];
  for (const [n, { row: x, i }] of requested.entries()) {
    const text = compact(x.source?.body ?? '');
    console.log(`${n+1}.#${i+1} ${x.year} ${operation === 'audit' ? decode(decisions[i]).gist + '｜' : ''}${text.length <= limit ? text : text.slice(0,limit)+' … '+text.slice(-110)}`);
  }
} else if (operation === 'build') {
  const { decisions, goldAudit, audit } = await import('./gist-review-decisions.mjs');
  const stats = [];
  const report = [
    '# D3 金句代表性核对', '',
    '按原回答的可用正文或接口摘要判断。结论只反映已读证据。', '',
    '| 案例 | 年份 | 回答 ID | 当前金句 | 结论 | 理由 | 同答新增候选 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  const cell = value => compact(value).replaceAll('|','\\|');
  const statuses = ['是','部分','否'];
  for (const t of topics) {
    const selected = gists(decisions[t.id]);
    assert.equal(selected.length,t.rows.length,`Wrong gist count: ${t.id}`);
    const count = { id:t.id, total:t.rows.length, high:0,medium:0,low:0,summary:0,full:0,
      audit:{ 忠实:0,偏差:0,错误:0 }, gold:{ 是:0,部分:0,否:0,added:0 } };
    const curated = new Set(t.answers.map(a=>a.id));
    const update = new Map();
    for (const [i,x] of t.rows.entries()) {
      const entry = decode(selected[i]);
      assert(entry.gist && [...entry.gist].length <= 40,`${t.id} ${i+1}: ${entry.gist}`);
      assert(x.source || entry.gistConfidence === 'low',`Missing captured evidence for ${x.row.id}`);
      count[entry.gistConfidence]++;
      count[x.source?.full ? 'full' : 'summary']++;
      const metadata = expanded.curatedMetadata[t.id][x.row.id];
      update.set(x.row.id,{ ...(curated.has(x.row.id) ? metadata : x.row), ...entry });
    }
    const audits = [...audit[t.id]];
    assert.equal(audits.length,40,`Wrong audit count: ${t.id}`);
    const results = { Y:'忠实', P:'偏差', N:'错误' };
    for (const code of audits) {
      assert(results[code],`Invalid audit code: ${code}`);
      count.audit[results[code]]++;
    }
    const entries = goldQuotes[t.id];
    assert.equal(goldAudit[t.id].length,entries.length,`Wrong gold count: ${t.id}`);
    for (const [i,gold] of entries.entries()) {
      const [code, reason, ...replacements] = goldAudit[t.id][i];
      const status = statuses[Number(code)-1];
      const x = t.rows.find(a=>a.row.id===gold.answerId);
      const updated = update.get(gold.answerId);
      assert(status && reason && x && updated);
      count.gold[status]++;
      for (const text of replacements) {
        assert(status !== '是' && [...text].length <= 60 && text.length > 0);
        assert(x.available.some(source=>source.body.includes(text)),`Unverified gold replacement ${gold.answerId}: ${text}`);
        const existing = updated.goldCandidates ?? [];
        if (existing.includes(text)) continue;
        updated.goldCandidates = [...existing,text];
        count.gold.added++;
      }
      report.push('| '+[t.shortTitle ?? t.id, x.year, gold.answerId, gold.text, status, reason, replacements.join(' ／ ') || '—'].map(value=>cell(String(value))).join(' | ')+' |');
    }
    expanded.samples[t.id] = expanded.samples[t.id].map(row=>update.get(row.id));
    for (const id of curated) expanded.curatedMetadata[t.id][id] = update.get(id);
    stats.push(count);
  }
  assert.equal(stats.reduce((sum,s)=>sum+s.total,0),602);
  assert.equal(report.length-6,70);
  writeFileSync(target,JSON.stringify(expanded,null,2)+'\n','utf8');
  writeFileSync(first,report.join('\n')+'\n','utf8');
  console.log(JSON.stringify(stats,null,2));
} else {
  throw new Error('Use gold <topic>, evidence <topic> <indices...>, audit <topic>, or build <data> <report>.');
}
