# 浏览器检查

`check-pages.mjs` 启动本地服务，从话题接口读取列表，在 Chromium 的 390 像素手机视口里检查首页和全部话题页：页面是否渲染出来，有没有应用错误、脚本异常、控制台报错、失败的请求或横向滚动条。失败的页面和原因会打印出来，并以非零状态退出。

由队友 jiuxin 编写。仓库根目录的 `.github/workflows/checks.yml` 在每个 PR 上运行数据校验、实时生成离线测试、前端构建和这项检查。

在仓库根目录运行：

```sh
node validation/check-galaxy-topics.mjs
node validation/check-additions.mjs
node validation/livegen-pipeline-test.mjs
pnpm --dir demo/web install --frozen-lockfile
pnpm --dir demo/web build
pnpm --dir validation/browser-checks install --frozen-lockfile
pnpm --dir validation/browser-checks exec playwright install --only-shell chromium
pnpm --dir validation/browser-checks check:pages
```

本机已经装了 Chromium 内核的浏览器时，可以把 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指向它，跳过下载浏览器那一步。
