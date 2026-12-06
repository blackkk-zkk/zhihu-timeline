# 知乎时间轴

> 同一个问题，知乎回答了十五年。

知乎时间轴把同一道知乎问题的历年回答铺成一条时间轴，让读者看到每一年有哪些观点、理由如何变化，以及哪些回答见证了转折。2026 知乎黑客松「AI × 知识与探索」赛道作品。

[在线体验](https://occasional-chicken-d4c3733002ffb-1529049574.tcloudbaseapp.com/) · [产品说明计划书](docs/产品说明计划书.md)

![首页的问题银河与时代切片](docs/images/home.jpg)

## 能看到什么

- **首页**有问题银河、时代切片、时代脉搏和代表时刻。拖动时间线可以回看当年的讨论。
- **话题页**有时间长河和「你站哪一边」，可看某一立场的历年占比，也能在题内搜索回答。摘句可以打开知乎原答。
- **实时生成**接受知乎问题的完整标题。系统采集靠前的约 200 条回答，用 AI 标注并复核立场，再生成时间长河。已整理的题可以直接打开。

目前整理了 26 道题，采集 17,823 条回答，逐条标注 4,993 条，覆盖 2011 至 2026 年。

![话题页的时间长河](docs/images/topic.jpg)

## 本地体验

需要 Node.js 24 和 pnpm。在仓库根目录安装依赖并构建前端。

```sh
pnpm --dir demo/web install --frozen-lockfile
pnpm --dir demo/web build
```

浏览已整理话题时，运行 `node server/index.mjs`。体验实时生成的演示流程时，使用演示模式启动服务。它使用已整理的回答，无需 API 凭证。

```sh
LIVEGEN_MODE=demo node server/index.mjs
```

PowerShell 中可以先运行 `$env:LIVEGEN_MODE = 'demo'`，再运行 `node server/index.mjs`。打开 `http://127.0.0.1:4173/`，在首页输入一道已整理题目的完整标题。

## 实时生成后端

| 环境变量 | 用途 |
| --- | --- |
| `LIVEGEN_MODE` | 选择是否开启实时生成或本地演示 |
| `ZHIHU_CLI` | 知乎命令行工具的路径 |
| `ZHIHU_ACCESS_SECRETS` 或 `ZHIHU_ACCESS_SECRET` | 知乎开放平台凭证 |
| `LIVEGEN_DEEPSEEK_KEY`、`LIVEGEN_DEEPSEEK_BASE`、`LIVEGEN_DEEPSEEK_MODEL` | DeepSeek 凭证、接口地址和模型 |
| `LIVEGEN_ALLOW_ORIGIN` | 允许调用后端的前端站点 |
| `LIVEGEN_JOB_YUAN`、`LIVEGEN_DAILY_YUAN` | 单题和每日模型预算 |
| `LIVEGEN_PER_IP`、`LIVEGEN_SITE_DAILY` | 访客和全站的每日生成限额 |
| `LIVEGEN_LIST_PAGES`、`LIVEGEN_LIST_DAILY`、`LIVEGEN_SEARCH_BUDGET` | 回答列表和搜索配额 |
| `LIVEGEN_DATA_DIR`、`HOST`、`PORT` | 生成数据目录、监听地址和端口 |

部署步骤见[实时生成部署说明](docs/实时生成部署说明.md)和[静态站点部署说明](docs/部署说明.md)。

## 开发与贡献

- Nagata 贡献了题内搜索。jiuxin 贡献了 PR 自动检查，覆盖数据校验、实时生成离线测试、前端构建及移动端页面检查。
- 参与开发前请阅读[协作说明](AGENTS.md)、[数据说明](server/data/README.md)和[改进方向](docs/改进方向.md)。

代码采用 [MIT 许可](LICENSE)。知乎回答摘句版权归原作者所有，数据仅用于本项目演示。
