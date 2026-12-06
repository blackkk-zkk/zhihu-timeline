import type { Api } from './index';
import type { OtherAnswer, Timeline, TopicSummary } from '../types';

/**
 * 静态部署（CloudBase 静态网站托管等，没有服务端）：数据是 demo/export-static.mjs 预先导出的 JSON 文件，
 * index.html 里的 <meta name="zt-static-data" content="./data/"> 指向数据目录。
 * 首页只取 topics.json，进某道题时再取那一题的文件。
 */
export function loadStaticApi(): Api | undefined {
  const base = document.querySelector<HTMLMetaElement>('meta[name="zt-static-data"]')?.content;
  if (!base) return undefined;
  async function get<T>(path: string): Promise<T> {
    const res = await fetch(base + path);
    if (!res.ok) throw new Error(res.status === 404 ? '找不到这个话题。' : `读取失败（${res.status}），请刷新重试。`);
    return res.json() as Promise<T>;
  }
  return {
    listTopics: () => get<TopicSummary[]>('topics.json'),
    getOtherAnswers: (id, year) => get<OtherAnswer[]>(`topics/${encodeURIComponent(id)}/${year}.json`),
    getTimeline: (id) => get<Timeline>(`topics/${encodeURIComponent(id)}.json`),
  };
}
