// 实时生成采集模块的自测：对任意一道题跑一次 collectQuestion，只打印统计，不保存任何原文。
// 用来看一道「不在 26 道题里」的问题能采到多少回答、各年份分布如何。
// 用法：ZHIHU_CLI=<知乎命令行工具路径> node validation/livegen-collect-test.mjs <问题链接> <题目原文> [回答列表页数=4] [搜索次数上限=8]
// 例：node validation/livegen-collect-test.mjs https://www.zhihu.com/question/22937279 "程序员工作只能做到 35 岁吗？之后的路是怎么走的呢？"
// 消耗：「问题发现」额度 = 回答列表页数（每天共 100），「知乎搜索」额度 ≤ 搜索次数上限。
import { collectQuestion, questionIdOf, zhihuCli } from '../server/livegen/collect.mjs';

const [url, title, pages = '4', searchBudget = '8'] = process.argv.slice(2);
const cliPath = process.env.ZHIHU_CLI;
if (!cliPath || !url || !title) throw new Error('需要 ZHIHU_CLI 环境变量，以及 问题链接、题目原文 两个参数。');
const questionId = questionIdOf(url);
if (!questionId) throw new Error('链接里没有问题编号');

const started = Date.now();
const result = await collectQuestion(
  { questionId, title },
  { cli: zhihuCli(cliPath), pages: Number(pages), searchBudget: Number(searchBudget), onProgress: (p) => process.stdout.write(`\r请求 ${p.calls} 次，已收集 ${p.total} 条`) },
);
const lengths = result.answers.map((a) => [...a.text].length).sort((a, b) => a - b);
const perYear = {};
for (const a of result.answers) perYear[a.year] = (perYear[a.year] ?? 0) + 1;
console.log('\n', {
  questionId,
  seconds: Math.round((Date.now() - started) / 1000),
  listCalls: result.listCalls,
  searchCalls: result.searchCalls,
  questionAnswers: result.questionTotal,
  listed: result.listed,
  undated: result.undated,
  answers: result.answers.length,
  exactDates: result.answers.filter((a) => a.dateSource === 'created').length,
  withVoteup: result.answers.filter((a) => a.voteup !== null).length,
  textLength: lengths.length ? { min: lengths[0], median: lengths[lengths.length >> 1], max: lengths.at(-1) } : null,
  perYear,
  stoppedAtCode: result.stopped,
});
