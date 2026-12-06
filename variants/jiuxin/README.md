# 第 11 项 · 自动检查

`check-pages.mjs` 启动本地服务，从话题接口读取列表，在 Chromium 的 390 像素手机视口中检查首页和全部话题页。脚本核对页面是否渲染、是否出现应用错误、脚本异常、浏览器控制台错误、请求失败或横向溢出。失败的页面路径和错误会写入日志，并以非零状态退出。

`package.json` 和 `pnpm-lock.yaml` 固定浏览器检查依赖。仓库根目录的 `.github/workflows/checks.yml` 在 PR 创建、更新提交或重新打开时运行两个原有数据校验脚本、前端类型检查和构建，以及浏览器检查。

在仓库根目录运行以下命令可复现检查：

```sh
node validation/check-galaxy-topics.mjs
node validation/check-additions.mjs
pnpm --dir demo/web install --frozen-lockfile
pnpm --dir demo/web build
pnpm --dir variants/jiuxin install --frozen-lockfile
pnpm --dir variants/jiuxin exec playwright install --only-shell chromium
pnpm --dir variants/jiuxin check:pages
```

本地也可以将 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指向已安装的 Chromium 内核浏览器，然后直接运行 `check:pages`。CI 使用 Playwright 安装的 Chromium。
