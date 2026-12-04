import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { timelines, topicSummaries } from '../server/timeline.mjs';

const dist = new URL('./web/dist/', import.meta.url);
const output = process.argv[2]
  ? resolve(process.argv[2])
  : fileURLToPath(new URL('./preview/知乎时间轴.html', import.meta.url));

const entry = await readFile(new URL('index.html', dist), 'utf8');
const scripts = [...entry.matchAll(/<script\b[^>]*\bsrc="\.\/(assets\/[\w-]+\.js)"[^>]*><\/script>/gu)];
const styles = [...entry.matchAll(/<link\b[^>]*\bhref="\.\/(assets\/[\w-]+\.css)"[^>]*>/gu)];
if (scripts.length !== 1 || styles.length !== 1 || entry.includes('modulepreload')) {
  throw new Error('需要包含一个脚本和一份样式的前端构建。请先运行 pnpm --dir demo/web build。');
}

const [script, style] = await Promise.all([
  readFile(new URL(scripts[0][1], dist), 'utf8'),
  readFile(new URL(styles[0][1], dist), 'utf8'),
]);
const data = JSON.stringify({
  topics: topicSummaries,
  timelines: Object.fromEntries(timelines),
}).replaceAll('<', '\\u003c');
const inlineScript = script.replace(/<\/script/giu, '<\\/script');
const inlineStyle = style.replace(/<\/style/giu, '<\\/style');
const html = entry
  .replace(styles[0][0], () => `<style>${inlineStyle}</style>`)
  .replace(scripts[0][0], () => `<script id="offline-demo-data" type="application/json">${data}</script>\n    <script type="module">${inlineScript}</script>`);

await mkdir(dirname(output), { recursive: true });
await writeFile(output, html, 'utf8');
console.log(output);
