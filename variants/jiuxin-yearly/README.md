# 第 13 项 · 数据按年懒加载

话题数据只携带各年「同年的其他回答」的条数。展开某年的列表后，才请求该年的回答。失败时可重试，在同一年收起再展开会复用已经读取的内容。

- 本地服务通过 `/api/topics/<id>/years/<year>` 提供年度回答。
- 静态导出将年度回答写入 `data/topics/<id>/<year>.json`。
- 单文件离线版继续使用内嵌回答。

在本目录用 Node.js 24 和 pnpm 运行：

```sh
pnpm --dir demo/web install --frozen-lockfile
pnpm --dir demo/web build
node server/index.mjs
```

打开 `http://127.0.0.1:4173/#/topic/involution`，在「这一年」展开「同年的其他回答」。浏览器网络面板会显示该年的请求。需要静态版或离线预览时，在构建后分别运行 `node demo/export-static.mjs` 或 `node demo/export-preview.mjs`。
