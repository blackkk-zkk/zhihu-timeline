# server/data：数据文件说明

网站上的 26 道题全部来自这里，服务端启动时读入（`server/timeline.mjs` 汇总）。数据由两方分工维护：Codex 负责采集和逐条标注，产出 `.json`；Claude 负责分类表和人工修正，写在 `.mjs` 里。人工修正不直接改 Codex 的 `.json`，所以 Codex 重新交付数据时修正不会丢。

## 文件一览

| 文件 | 内容 | 维护 |
| --- | --- | --- |
| `cases.mjs` | 最早整理的 3 道题（ChatGPT、逃离北上广、内卷）：分类表、精选样本、旧回答复查案例 | Claude |
| `gold-quotes.mjs` | 这 3 道题的时代金句，构建时逐字核对原文 | Claude |
| `expanded-samples.json` | 这 3 道题的扩充样本、补查到的时间和赞同数、时代词汇 | Codex |
| `galaxy-topics.mjs` | 其余 23 道题的分类表（立场、理由、判断指引）和人工修正（见下） | Claude |
| `galaxy-samples.json` | 这 23 道题按年取的回答样本（每年最多 50 条）、接口摘要短摘、金句候选 | Codex |
| `galaxy-topics.json` | 这 23 道题的逐条标注：立场、理由、一句话观点概括，以及转折点、时代词汇、金句、抽查结果。**生成文件，不要手改** | Codex |
| `ranked-additions.json` | 按每年高赞补充标注的回答，并入对应题的样本（`validation/check-additions.mjs` 校验） | Codex |
| `ranked-excluded.json` | 补标时看过、但归不了类的回答和原因（不进页面） | Codex |
| `refresh-samples.json` | 26 道题已采集的全部回答（17,747 条）：年份、时间、赞同数、55 字以内短摘句；`metadata` 是后来逐条核实的准确时间和赞同数（2,050 条） | Codex |
| `vote-observations.json` | 赞同数核实的出处：回答编号、赞同数、观察时间（UTC）、公开链接 | Codex |
| `galaxy-questions.json` | 26 道题在知乎问题页上的回答数、浏览量、关注数（2026-12-03 核对） | Codex |
| `term-stoplist.mjs` | 时代词汇的虚词和题面词过滤表 | Claude |

## galaxy-topics.mjs 里的人工修正

- `checked: [认同, 抽查]`：Claude 另抽样本核对立场的结果，页面「样本说明」里会写出来。
- `include`：D7 排除了、但按现在的分类表能归类的回答，由 Claude 补标收回。摘句必须是接口摘要原文，服务端启动时核对，对不上直接报错。
- `goldFix`：换掉读不通的金句或换主金句。新金句必须是原文。

## 页面怎么用这些数据

- 立场占比、转折点、时代词汇、金句：只用逐条标注过的回答。
- 「按赞同票」细柱：只用有准确赞同数的标注回答；某个时期有赞同数的回答不到 5 条或不到三成时不画。
- 「同年的其他回答」：`refresh-samples.json` 里没标立场、有短摘句的回答，只列出处，不计入任何统计；推广、外链残留和脏话不列。
- 首页时代切片：服务端按题按年算好，挂在 `/api/topics` 的 `pulse` 字段。

## 规矩

- 不放全文、原始接口响应和任何凭证。展示摘句不超过 120 字，金句不超过 60 字且必须是原文。
- 「支付宝服务器炸了」和「最震撼的一张图」两题已按团队决定删除，不要再加回来。
- 改完数据先跑校验：`node validation/check-galaxy-topics.mjs`（检查 `galaxy-topics.json`），再启动服务端确认没有报错。
