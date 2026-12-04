# AGENTS.md：参与开发的规矩

写给参与这个仓库的人和 AI 编程助手（Codex、Claude Code 等）。动手前请先读完。

## 项目是什么

「知乎时间轴」：把知乎上同一个问题在不同年份的回答铺成时间轴。首页是问题银河和时代切片，话题页是一道题的时间长河。线上版是纯静态网站。

## 改进版放在 variants/，原版不要动

- 仓库根目录下的 `demo/`、`server/`、`validation/`、`docs/` 等都是原版，**不要修改**。
- 每个人的改进版放在 `variants/<名字>/`：先把根目录的 `demo/`、`server/`、`validation/` 复制进去，再在里面改。下文的命令都在这个文件夹里运行。
- 改进版的 `README.md` 要写清改了哪些文件、为什么改、怎么看效果；最后会挑选改动整合进原版。
- 具体做法见 `variants/README.md`。

## 常用命令（在仓库根目录，或你的 `variants/<名字>/` 文件夹里运行）

| 做什么 | 命令 |
| --- | --- |
| 安装依赖 | `pnpm --dir demo/web install --frozen-lockfile` |
| 类型检查和构建前端 | `pnpm --dir demo/web build` |
| 启动本地服务（`http://127.0.0.1:4173/`） | `node server/index.mjs` |
| 前端开发热更新（另开终端） | `pnpm --dir demo/web dev` |
| 校验 D7 标注数据 | `node validation/check-galaxy-topics.mjs` |
| 校验补标数据 | `node validation/check-additions.mjs` |
| 导出线上静态版 | `node demo/export-static.mjs`（先构建前端） |

## 改完必须检查

1. `pnpm --dir demo/web build` 通过，类型检查不报错。
2. 改了 `server/data` 的话，两个校验脚本都要通过。
3. 启动本地服务后，首页和 26 个话题页都能打开，浏览器 Console 里没有红色报错，手机宽度下没有横向滚动条。
4. PR 里写清改了什么、怎么验证的，附截图更好。

## 数据规矩（最重要）

- **生成文件不要手改**：`server/data/galaxy-topics.json`、`ranked-additions.json`、`ranked-excluded.json`、`refresh-samples.json` 都是采集和标注流程的产物。
- **人工修正写在 `server/data/galaxy-topics.mjs`**：
  - `relabel`：改标或剔除；
  - `include`：收回被排除的回答；
  - `goldFix`：换金句；
  - `checked`：抽查结果。
  
  服务端启动时会核对，对不上会直接报错。
- **红线**：
  - 不放任何凭证，也不放回答全文和原始接口响应；
  - 展示摘句不超过 120 字；
  - 金句不超过 60 字，而且必须是接口摘要里的原文。
- **不要加回来的东西**：
  - 「支付宝服务器炸了」和「最震撼的一张图」两道题（已按团队决定删除）；
  - 旧回答复查页面。
- 每个数据文件的说明见 `server/data/README.md`。

## 写页面文字的风格

- 中文，具体，少用形容词。能写数字就写数字，能举原话就举原话。
- 只说「本次样本」，不说「知乎用户认为」「大家觉得」。
- 页面上不堆免责声明。可信靠的是每个数字都能点开看到对应的回答，而不是多写几句提示。
- 推算出来的年份写「约 2016」。

## 前端约定

- 路由用 hash 模式（`#/topic/<id>`），静态托管不需要配置重写规则。
- 前端读数据有四种方式，`demo/web/src/api/` 下按顺序判断：
  1. 单文件离线版；
  2. 静态部署，读 `./data/` 下的 JSON；
  3. 示例数据；
  4. 本地服务端。
  
  新增接口时，四种都要考虑到。
- 银河在 `components/Galaxy.tsx`（Canvas 粒子加 SVG 交互层），时代切片的选题规则在 `lib/pulse.ts`，话题页在 `pages/Topic.tsx`。
- 系统开启「减少动态效果」时要关闭动画。

## 部署

改动合进 main 后，运行 `node demo/export-static.mjs`，把 `demo/static-site/` 整个覆盖上传到 CloudBase 静态托管，再刷新缓存。详见 `docs/部署说明.md`。
