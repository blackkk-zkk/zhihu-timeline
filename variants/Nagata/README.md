# Nagata 的改进版

话题页时间轴下的「我的回答放在哪一年？」可以输入个人回答并选择最接近的立场。拖动或播放时间轴时，`demo/web/src/components/PersonalAnswer.tsx` 按当前年份显示该立场在已标注回答中的条数和占比。超过半数为多数，正好一半单列。输入仅在当前话题页临时保留。

在话题页的「搜索本题回答」输入关键词，例如在「程序员 35 岁」中输入「转行」。表格按年份和立场显示匹配数量。点击数量可查看原文节选、AI 观点概括和原回答链接。

搜索使用已标注样本，按连续文字匹配，区分英文大小写。新增组件 `demo/web/src/components/AnswerSearch.tsx` 负责筛选和分组，`pages/Topic.tsx` 接入话题页，`components/EvidenceDrawer.tsx` 高亮命中文字，样式位于 `styles/app.css`（后三个路径相对于 `demo/web/src/`）。

在本目录运行 `pnpm --dir demo/web install --frozen-lockfile`、`pnpm --dir demo/web build` 和 `node server/index.mjs`，打开 http://127.0.0.1:4173/#/topic/coder-35 查看。
