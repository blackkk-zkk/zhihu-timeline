// 导出静态网站：前端构建 + 预先算好的数据 JSON（data/topics.json、data/topics/<id>.json），整个文件夹上传到 CloudBase 静态网站托管（或任何静态托管）即可。
// 用法：先构建前端（demo/web 下 npx tsc -p . && npx vite build），再 node demo/export-static.mjs [输出目录]
// 默认输出到 demo/static-site/
// 实时生成后端的地址写在导出目录的 livegen-config.json 里（{ "base": "https://后端地址" }）：
// 可以导出时用 LIVEGEN_BASE=https://后端地址 填好，也可以部署后直接改这个文件。base 为空时首页不显示实时生成入口。
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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
const livegenBase = (process.env.LIVEGEN_BASE ?? '').trim().replace(/\/$/u, '');
if (livegenBase && !/^(?:https:\/\/|http:\/\/(?:127\.0\.0\.1|localhost)[:/])[^\s"<>]+$/u.test(livegenBase)) throw new Error('LIVEGEN_BASE 要是 https:// 开头的后端地址（本机测试可用 http://127.0.0.1:端口）');
const metas = ['<meta name="zt-static-data" content="./data/" />'];
await writeFile(resolve(out, 'index.html'), entry.replace('<head>', `<head>\n    ${metas.join('\n    ')}`), 'utf8');
// 实时生成后端地址的配置文件：后端部署好以后，只改这个文件里的 base 再上传，首页就会出现「实时生成」入口
await writeFile(resolve(out, 'livegen-config.json'), `${JSON.stringify({ base: livegenBase }, null, 2)}\n`, 'utf8');
await mkdir(resolve(out, 'data/topics'), { recursive: true });
const json = (value) => JSON.stringify(value);
await writeFile(resolve(out, 'data/topics.json'), json(topicSummaries));
for (const [id, timeline] of timelines) await writeFile(resolve(out, `data/topics/${id}.json`), json(timeline));
console.log(`${out}\n话题 ${timelines.size} 个${livegenBase ? `，实时生成后端 ${livegenBase}` : '，未接实时生成后端'}`);
