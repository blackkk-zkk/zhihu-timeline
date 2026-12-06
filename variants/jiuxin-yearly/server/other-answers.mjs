export function splitOtherAnswers({ others = [], ...timeline }) {
  const byYear = new Map();
  for (const answer of others) {
    if (!byYear.has(answer.year)) byYear.set(answer.year, []);
    byYear.get(answer.year).push(answer);
  }
  const otherAnswerCounts = Object.fromEntries(
    Array.from(byYear, ([year, answers]) => [year, answers.length]),
  );
  return { summary: { ...timeline, otherAnswerCounts }, byYear };
}
