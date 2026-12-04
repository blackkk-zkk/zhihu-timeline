import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const defaultData = new URL('../server/data/', import.meta.url);
const data = process.env.D2_DATA_DIR ? pathToFileURL(resolve(process.env.D2_DATA_DIR) + '/') : defaultData;
const input = new URL('expanded-samples.json', data);
const expanded = JSON.parse(readFileSync(input, 'utf8'));
const { casebook } = await import(new URL('cases.mjs', data));
const captureDir = process.env.D2_CAPTURE_DIR ? resolve(process.env.D2_CAPTURE_DIR) : resolve('validation');
const read = name => {
  const path = resolve(captureDir, name);
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
};
const lines = name => read(name).split(/\r?\n/u).filter(Boolean).map(JSON.parse);
const captures = [
  ...lines('time-machine-answer-pages.local.ndjson'),
  ...lines('bulk-answer-pages.local.ndjson'),
  ...lines('time-machine-case-expansion.local.ndjson'),
  ...lines('time-machine-case-enlargement.local.ndjson'),
  ...(JSON.parse(read('time-machine-case-research.local.json') || '{}').items ?? []),
  ...lines('d1-ranked-search.local.ndjson').flatMap(row => row.rows),
  ...lines('bulk-dated-search.local.ndjson').flatMap(row => row.rows),
  ...lines('d2-full-text.local.ndjson'),
];
const sourceById = new Map();
for (const row of captures) {
  if (!sourceById.has(row.id)) sourceById.set(row.id, []);
  const text = row.fullText ?? row.excerpt;
  if (text) sourceById.get(row.id).push({ text, kind: row.fullText ? 'full' : 'summary', questionId: row.questionId });
}

const yearOf = row => row.year ?? new Date((row.createdAt + 28800) * 1000).getUTCFullYear();
const topics = casebook.map(topic => {
  const curated = new Map(topic.answers.map(row => [row.id, row]));
  const rows = [...topic.answers, ...expanded.samples[topic.id]].map(row => {
    const sources = (sourceById.get(row.id) ?? []).filter(s => s.questionId === topic.questionId);
    const meta = expanded.curatedMetadata?.[topic.id]?.[row.id];
    const full = sources.find(s => s.kind === 'full');
    const longest = sources.reduce((best, next) => next.text.length > best.text.length ? next : best, { text: row.quote, kind: 'summary' });
    return { row, source: full ?? longest, sources, meta, curated: curated.has(row.id), year: yearOf(row) };
  });
  // Sort by the written year first, and by answer ID within that year.
  rows.sort((a, b) => a.year - b.year || (BigInt(a.row.id) < BigInt(b.row.id) ? -1 : 1));
  assert.equal(new Set(rows.map(({ row }) => row.id)).size, rows.length);
  return { ...topic, rows };
});
const compact = s => s.replace(/\s+/gu, ' ').trim();
const vote = x => x.meta?.voteup ?? x.row.voteup;
const formats = {
  chatgpt: {
    A: ['capability','training'], B: ['capability','search'], C: ['reliability','errors'],
    D: ['conditions','integration'], E: ['conditions','business'],
  },
  'leaving-megacities': {
    A: ['leave','living'], B: ['leave','industry'], C: ['leave','ties'], D: ['leave','transit'], E: ['leave','income'],
    F: ['stay','living'], G: ['stay','industry'], H: ['stay','ties'], I: ['stay','transit'], J: ['stay','income'],
    K: ['tradeoff','living'], L: ['tradeoff','industry'], M: ['tradeoff','ties'], N: ['tradeoff','transit'], O: ['tradeoff','income'],
  },
  involution: {
    A: ['competition','strategies'], B: ['labor','work'], C: ['structure','allocation'], D: ['structure','meaning'],
  },
};

const [operation, topicId, first, last] = process.argv.slice(2);
const topic = topics.find(item => item.id === topicId);
const seed = 'zhihu-time-machine-d2-20261202';
const hash = value => createHash('sha256').update(value).digest('hex');
const auditOrder = rows => rows.map((row, index) => ({ row, index }))
  .sort((a,b) => hash(seed+':'+a.row.row.id).localeCompare(hash(seed+':'+b.row.row.id))).slice(0,40);
if (operation === 'read' || operation === 'audit') {
  const n = Number(process.env.D2_REVIEW_CHARS ?? 150);
  const indexed = operation === 'read' ? topic.rows.map((row,index) => ({ row,index })).slice(Number(first)-1,Number(last)) : auditOrder(topic.rows);
  for (const {row: x,index} of indexed) console.log(`${index+1} ${x.year} ${compact(x.source.text).slice(0,n)}`);
} else if (operation === 'gold') {
  for (const year of process.argv.slice(3).map(Number)) {
    for (const x of topic.rows.filter(row => row.year === year && Number.isSafeInteger(vote(row)))
      .sort((a,b) => vote(b)-vote(a)).slice(0,8)) {
      console.log(`${year} ${x.row.id} ${vote(x)} ${JSON.stringify(x.source.text.slice(0,390))}`);
    }
  }
} else if (operation === 'build') {
  const destination = resolve(process.argv[3]);
  const curatedDestination = resolve(process.argv[4]);
  const { decisions, additionalGold, audit } = await import('./content-review-decisions.mjs');
  const results = [];
  const output = structuredClone(expanded);
  output.curatedMetadata ??= {};
  const curatedLabels = new Map();
  for (const topic of topics) {
    const labels = decisions[topic.id].join(' ').trim().split(/\s+/u);
    assert.equal(labels.length, topic.rows.length, `Decision count ${topic.id}`);
    assert.equal(audit[topic.id].length, 40, `Audit count ${topic.id}`);
    const stats = { id: topic.id, total: labels.length, summary: 0, full: 0, candidates: 0, addedCandidates: 0, agreements: 0,
      stances: Object.fromEntries(topic.stances.map(s => [s.key,0])), confidence: { high:0, medium:0, low:0 } };
    const byId = new Map();
    const curated = output.curatedMetadata[topic.id] ??= {};
    for (const [i,x] of topic.rows.entries()) {
      const [key, confidence = ''] = labels[i].match(/^([A-Oa-o])([!?]?)$/u)?.slice(1) ?? [];
      assert(key && formats[topic.id][key.toUpperCase()], `Invalid decision ${topic.id}:${i+1} ${labels[i]}`);
      const [stance, reason] = formats[topic.id][key.toUpperCase()];
      const labelConfidence = confidence === '?' || key === key.toLowerCase() ? 'low' : confidence === '!' ? 'high' : 'medium';
      assert(x.source.text.trim(), `No evidence for ${x.row.id}`);
      stats.stances[stance]++;
      stats[x.source.kind]++;
      stats.confidence[labelConfidence]++;
      const previous = x.meta ?? x.row;
      const added = additionalGold[x.row.id] ?? [];
      const goldCandidates = [...new Set([...(previous.goldCandidates ?? []), ...added])];
      for (const phrase of goldCandidates) assert([...phrase].length <= 60
        && x.sources.some(source => source.text.includes(phrase)), `Unverified candidate ${x.row.id}: ${phrase}`);
      stats.candidates += goldCandidates.length;
      stats.addedCandidates += added.length;
      const updated = {
        stance, reason, labelConfidence, labelSource: x.source.kind,
        textKind: x.source.kind === 'full' ? 'full' : 'excerpt',
        textLength: x.source.kind === 'full' ? [...x.source.text].length : null,
        ...(goldCandidates.length ? { goldCandidates } : {}),
      };
      if (x.curated) {
        curated[x.row.id] = { ...x.meta, id: x.row.id, ...updated };
        curatedLabels.set(x.row.id, updated);
      } else byId.set(x.row.id, { ...x.row, ...updated });
    }
    for (const [{index}, label] of auditOrder(topic.rows).map((item,i) => [item,audit[topic.id][i]])) {
      const assigned = formats[topic.id][labels[index][0].toUpperCase()][0];
      assert(topic.stances.some(s=>s.key===label), `Invalid audit stance for ${topic.id}`);
      if (assigned === label) stats.agreements++;
    }
    output.samples[topic.id] = expanded.samples[topic.id].map(row => byId.get(row.id));
    results.push(stats);
  }
  for (const id of Object.keys(additionalGold)) assert(topics.some(topic => topic.rows.some(x => x.row.id === id)), `Unknown gold answer ${id}`);
  const curatedFile = new URL('cases.mjs', data);
  const originalCases = readFileSync(curatedFile, 'utf8');
  const oldSignature = 'function answer(id, createdAt, editedAt, voteup, stance, reason, quote) {\n  return { id, createdAt, editedAt, voteup, stance, reason, quote };';
  const newSignature = 'function answer(id, createdAt, editedAt, voteup, stance, reason, labelConfidence, labelSource, textLength, quote) {\n  const textKind = labelSource === \'full\' ? \'full\' : \'excerpt\';\n  return { id, createdAt, editedAt, voteup, stance, reason, labelConfidence, labelSource, textKind, textLength, quote };';
  assert(originalCases.replaceAll('\r\n','\n').includes(oldSignature), 'Unexpected curated answer helper');
  const used = new Set();
  const curatedCases = originalCases.replaceAll('\r\n','\n').replace(oldSignature, newSignature)
    .replace(/(\banswer\('(\d+)', \d+, \d+, \d+, )'[^']+', '[^']+',/gu, (_line, start, id) => {
      const label = curatedLabels.get(id);
      assert(label && !used.has(id), `Unexpected curated answer record ${id}`);
      used.add(id);
      return `${start}'${label.stance}', '${label.reason}', '${label.labelConfidence}', '${label.labelSource}', ${label.textLength},`;
    });
  assert.equal(used.size, curatedLabels.size, 'Curated answer labels incomplete');
  writeFileSync(destination, JSON.stringify(output,null,2)+'\n','utf8');
  writeFileSync(curatedDestination, curatedCases, 'utf8');
  console.log(JSON.stringify(results,null,2));
} else {
  throw new Error('Use read <topic> <first> <last>, audit <topic>, gold <topic> <years...>, or build <samples-output> <cases-output>.');
}
