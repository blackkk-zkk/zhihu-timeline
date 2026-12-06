import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { timelines, topicSummaries } from './timeline.mjs';

import { splitOtherAnswers } from './other-answers.mjs';

const topicPayloads = new Map(Array.from(timelines, ([id, timeline]) => [id, splitOtherAnswers(timeline)]));

const staticRoot = new URL('../demo/web/dist/', import.meta.url);
const staticTypes = new Map([
  ['html', 'text/html; charset=utf-8'],
  ['js', 'text/javascript; charset=utf-8'],
  ['css', 'text/css; charset=utf-8'],
  ['svg', 'image/svg+xml'],
]);

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function serveStatic(path, response) {
  const filename = path === '/' ? 'index.html' : path.slice(1);
  if (filename !== 'index.html' && !/^assets\/[A-Za-z0-9_-]+\.(?:js|css|svg)$/.test(filename)) return false;
  try {
    const body = await readFile(new URL(filename, staticRoot));
    response.writeHead(200, { 'Content-Type': staticTypes.get(filename.split('.').at(-1)) });
    response.end(body);
    return true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}

export function createTimelineServer() {
  return createServer(async (request, response) => {
    const path = request.url.split('?', 1)[0];
    try {
      if (request.method !== 'GET') return sendJson(response, 405, { message: '本地版收录精选案例。' });
      if (path === '/api/topics') return sendJson(response, 200, topicSummaries);
      if (path.startsWith('/api/topics/')) {
        const [id, section, year, ...rest] = path.slice('/api/topics/'.length).split('/');
        const topic = topicPayloads.get(id);
        if (topic && section === undefined) return sendJson(response, 200, topic.summary);
        if (topic && section === 'years' && /^\d{4}$/.test(year) && !rest.length) {
          return sendJson(response, 200, topic.byYear.get(Number(year)) ?? []);
        }
        return sendJson(response, 404, { message: '找不到该话题。' });
      }
      if (await serveStatic(path, response)) return;
      return sendJson(response, 404, { message: '找不到此页面。' });
    } catch {
      if (!response.headersSent) sendJson(response, 500, { message: '暂时无法读取本地案例，请重试。' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? '4173');
  const host = process.env.HOST ?? '127.0.0.1'; // 云托管等容器部署时设 HOST=0.0.0.0
  createTimelineServer().listen(port, host, () => console.log(`知乎时间轴 http://${host}:${port}/`));
}
