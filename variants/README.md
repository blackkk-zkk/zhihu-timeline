# 改进版（variants）

每个人在这里建一个自己的文件夹，放自己的改进版。**仓库根目录下的原版文件请不要改。** 最后会挑选各改进版里的改动，整合进原版再提交。

## 怎么开始

1. 新建 `variants/<你的名字>/`，用拼音或英文，比如 `variants/zhangsan/`。
2. 把根目录下的 `demo/`、`server/`、`validation/` 三个文件夹整个复制进去。
3. 之后所有命令都在你自己的文件夹里运行：

   ```sh
   cd variants/zhangsan
   pnpm --dir demo/web install
   pnpm --dir demo/web build
   node server/index.mjs
   ```

   想和原版同时运行，就换个端口：macOS / Linux 用 `PORT=4174 node server/index.mjs`；Windows PowerShell 先运行 `$env:PORT=4174`，再运行 `node server/index.mjs`。
4. 只改自己文件夹里的文件。

## 交之前检查

- 能构建、能启动；首页和 26 个话题页都能打开，浏览器 Console 没有红色报错，手机宽度下没有横向滚动条。
- 改了数据的话，在自己文件夹里运行 `node validation/check-galaxy-topics.mjs` 和 `node validation/check-additions.mjs`。
- 在文件夹里写好 `README.md`（模板见下）。
- 提交前用 `git status` 看一眼，确认改动全在自己的文件夹里。

## README 模板

```markdown
# <名字> 的改进版

## 一句话
改了什么。

## 具体改动
- 改了哪些文件（列出路径）：
- 为什么改：

## 怎么看效果
运行方式；点开哪个页面、看哪里。

## 截图
```

改的文件越集中、说明写得越清楚，越容易被整合进最终版本。
