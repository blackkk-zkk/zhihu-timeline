# 知乎时间轴

> 同一个问题，知乎回答了十五年。

把知乎上被问了很多年的问题，按回答的发布时间铺成一条时间轴：每一年的人站在哪一边、因为什么、哪一年出现了转折，都能落到具体的原回答上。

2026 知乎黑客松「AI × 知识与探索」赛道参赛作品。

![首页：问题银河与时代切片](docs/images/home.jpg)

![话题页：一道题的时间长河](docs/images/topic.jpg)

## 有什么

- **首页**
  - **问题银河**：2011 年到此刻，6 个领域、26 道题。
  - **时代切片**：拖动金针回到某一年，看那一年最有动静的 5 道题。
  - **时代脉搏**：一条心电图，峰越高，这一年出现转折的问题越多。
- **话题页**
  - **时间长河**：可拖动、可播放。
  - 往下依次是「这一年」、词汇、结论、立场、理由。

数据规模：共采集 17,747 条回答。每道题按年取高赞回答，由 AI 逐条读过、标出立场和理由，再由另一个模型抽查修正。所有摘句都链接回原回答。

## 快速开始

需要 Node.js 24 和 pnpm。在仓库根目录运行：

```sh
pnpm --dir demo/web install --frozen-lockfile
pnpm --dir demo/web build
node server/index.mjs
```

然后在浏览器打开 `http://127.0.0.1:4173/`。

改前端时，保留上面的服务端，另开一个终端运行 `pnpm --dir demo/web dev`。

## 目录

```
demo/web/            前端（React + TypeScript + Vite）
demo/export-static.mjs   导出线上静态版 → demo/static-site/
demo/export-preview.mjs  导出单文件离线预览 → demo/preview/
server/              本地服务端（零依赖 Node）
server/data/         全部数据（说明见 server/data/README.md）
validation/          数据校验脚本，以及数据采集、组装脚本
docs/                计划书、部署说明、改进方向
```

## 文档

- [产品说明计划书](docs/产品说明计划书.md)
- [部署说明](docs/部署说明.md)：线上版是纯静态网站，部署在腾讯云 CloudBase 静态托管上。
- [改进方向](docs/改进方向.md)：想过、但还没做的功能，欢迎挑着做。
- [数据说明](server/data/README.md)：每个数据文件是什么、谁维护、哪些不能手改。
- [AGENTS.md](AGENTS.md)：参与开发的规矩，人和 AI 助手都请先读这份。
- [改进版](variants/README.md)：每个人的改进版放在 `variants/` 下，原版不动。

## 数据与版权

`server/data/` 里的回答摘句、链接、时间和赞同数来自知乎公开回答，版权归原作者所有，仅用于本项目演示。这部分数据不适用本仓库的开源许可。我们只保存不超过 120 字的摘句，不保存全文和答主昵称。

`validation/` 里的采集脚本需要知乎开放平台凭证和本地原始数据才能运行，放在这里是为了说明数据是怎么来的，日常开发不需要运行。

## 许可

代码采用 [MIT 许可](LICENSE)，`server/data/` 中的知乎内容除外（见上文）。
