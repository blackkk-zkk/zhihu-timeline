import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ndjson, questionUrl, questions, yearInChina } from './collect-galaxy.mjs';

const [captures, aPath, bPath] = process.argv.slice(2);
assert.ok(captures && aPath && bPath, 'Usage: check-galaxy.mjs CAPTURES A_JSON B_JSON');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const rows = read(aPath);
const b = read(bPath);
const catalog = new Map(rows.map(q => [q.id, q]));
assert.deepEqual([...catalog.keys()].sort(), questions.map(q => q.id).sort());
assert.deepEqual(Object.keys(b.questions).sort(), questions.filter(q => !q.topicId).map(q => q.id).sort());

const textByAnswer = new Map();
for (const name of readdirSync(captures).filter(file => /^(d5-(pages|search|enrich-(priority|others))|d6-(pages|search-(priority|others)))\.local\.ndjson$/u.test(file))) {
  for (const response of ndjson(join(captures, name))) {
    for (const row of response.rows) {
      if (!row.text) continue;
      const qid = row.questionId ?? response.questionId;
      const key = `${qid}/${row.id}`;
      const list = textByAnswer.get(key) ?? [];
      list.push(row.text);
      textByAnswer.set(key, list);
    }
  }
}

const counters = { questions: catalog.size, bQuestions: Object.keys(b.questions).length, observedA: 0,
  sampleB: 0, withVoteup: 0, candidateQuotes: 0, yearsWithSamples: 0 };
for (const q of catalog.values()) {
  assert.equal(q.url, questionUrl(q.id));
  assert.ok(!Number.isNaN(Date.parse(q.fetchedAt)));
  const sum = Object.values(q.answersByYear).reduce((a, count) => a + count, 0);
  assert.equal(sum, q.yearAudit.sum);
  assert.equal(sum + q.yearAudit.unplaced, q.yearAudit.observedAnswers);
  assert.equal(q.answerCount === null ? null : q.answerCount - sum, q.yearAudit.answerCountDelta);
  if (q.providedMetadata) assert.equal(q.providedMetadata.answerCount - sum, q.providedMetadata.answerCountMinusObservedYearSum);
  assert.ok(q.topVoted.length <= 5 && q.topVoted.every((a, i, list) => !i || list[i - 1].voteup >= a.voteup));
  assert.ok(q.yearSource !== 'exact' || (q.yearCountScope === 'complete' && sum === q.answerCount));
  counters.observedA += sum;
}
const seen = new Set();
const validVotes = n => Number.isSafeInteger(n) && n >= 0;
for (const [qid, q] of Object.entries(b.questions)) {
  const a = catalog.get(qid);
  for (const [key, year] of Object.entries(q.years)) {
    assert.equal(year.observed, a.answersByYear[key] ?? 0);
    assert.equal(year.sampleCount, Math.min(year.observed, 50));
    assert.equal(year.sampleCount, year.samples.length);
    assert.equal(year.withVoteup, year.samples.filter(r => validVotes(r.voteup)).length);
    assert.ok(year.rankScope !== 'site' || (year.total !== null && a.yearSource === 'exact'));
    if (year.sampleCount) counters.yearsWithSamples++;
    counters.sampleB += year.sampleCount;
    counters.withVoteup += year.withVoteup;
    let previousVotes = Infinity;
    for (const [i, row] of year.samples.entries()) {
      assert.match(row.id, /^\d+$/u);
      assert.ok(!seen.has(row.id), `Duplicate answer ${row.id}`);
      seen.add(row.id);
      assert.equal(row.url, `${questionUrl(qid)}/answer/${row.id}`);
      assert.equal(row.year, Number(key));
      if (row.estimated) assert.equal(row.createdAt, null);
      else assert.equal(yearInChina(row.createdAt), Number(key));
      const voteValue = row.voteup ?? -1;
      assert.ok(voteValue <= previousVotes, `Votes out of order in ${qid}/${key}`);
      previousVotes = voteValue;
      for (const quote of [row.quote, ...row.goldCandidates].filter(Boolean)) {
        const length = [...quote].length;
        assert.ok(length >= 16 && length <= 60 && row.excerptLength > length, `Invalid excerpt length in ${row.id}`);
        assert.ok(textByAnswer.get(`${qid}/${row.id}`)?.some(text => text.includes(quote)), `Quote missing in matching API summary ${row.id}`);
      }
      if (row.goldCandidates.length) assert.ok(i < 10 && validVotes(row.voteup));
      counters.candidateQuotes += row.goldCandidates.length;
    }
  }
}
if (b.originalQuestions) {
  assert.deepEqual(Object.keys(b.originalQuestions).sort(), questions.filter(q => q.topicId).map(q => q.id).sort());
  for (const [qid, bundle] of Object.entries(b.originalQuestions)) {
    const meta = catalog.get(qid);
    assert.equal(bundle.topicId, meta.topicId);
    assert.equal(bundle.scope, 'observed');
    assert.equal(new Set(bundle.answers.map(row => row.id)).size, meta.yearAudit.observedAnswers);
    assert.equal(bundle.answers.length, meta.yearAudit.observedAnswers);
    assert.equal(bundle.answers.filter(row => row.voteup !== null).length, meta.yearAudit.withVoteup);
    assert.equal(bundle.answers.filter(row => row.createdAt !== null && row.voteup !== null).length, meta.yearAudit.withExactDateAndVoteup);
  }
}
console.log(JSON.stringify(counters));
