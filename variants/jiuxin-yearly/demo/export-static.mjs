// 导出静态网站：前端构建 + 预先算好的数据 JSON（data/topics.json、data/topics/<id>.json），整个文件夹上传到 CloudBase 静态网站托管（或任何静态托管）即可。
// 用法：先构建前端（demo/web 下 npx tsc -p . && npx vite build），再 node demo/export-static.mjs [输出目录]
// 默认输出到 demo/static-site/
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitOtherAnswers } from '../server/other-answers.mjs';
import { timelines, topicSummaries } from '../server/timeline.mjs';

const dist = fileURLToPath(new URL('./web/dist/', import.meta.url));
const out = resolve(process.argv[2] ?? fileURLToPath(new URL('./static-site/', import.meta.url)));

const entry = await readFile(resolve(dist, 'index.html'), 'utf8').catch(() => {
  throw new Error('没有找到前端构建，请先在 demo/web 下运行 npx tsc -p . && npx vite build。');
});
if (!entry.includes('./assets/')) throw new Error('前端构建的资源路径不是相对路径（./assets/），静态托管放在子目录时会找不到。');

await rm(out, { recursive: true, force: true });
await cp(dist, out, { recursive: true });
// 告诉前端：数据在 ./data/ 下的静态文件里，不走 /api
await writeFile(resolve(out, 'index.html'), entry.replace('<head>', '<head>\n    <meta name="zt-static-data" content="./data/" />'), 'utf8');
await mkdir(resolve(out, 'data/topics'), { recursive: true });
const json = (value) => JSON.stringify(value);
await writeFile(resolve(out, 'data/topics.json'), json(topicSummaries));
for (const [id, timeline] of timelines) {
  const { summary, byYear } = splitOtherAnswers(timeline);
  await writeFile(resolve(out, `data/topics/${id}.json`), json(summary));
  if (!byYear.size) continue;
  const dir = resolve(out, 'data/topics', id);
  await mkdir(dir, { recursive: true });
  for (const [year, answers] of byYear) {
    await writeFile(resolve(dir, `${year}.json`), json(answers));
  }
}
console.log(`${out}\n话题 ${timelines.size} 个`);
