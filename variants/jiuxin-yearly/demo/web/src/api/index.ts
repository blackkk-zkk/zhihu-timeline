import type { OtherAnswer, Timeline, TopicSummary } from '../types';
import { httpApi } from './http';
import { mockApi } from './mock';
import { loadPortableApi } from './portable';
import { loadStaticApi } from './static';

export interface Api {
  listTopics(): Promise<TopicSummary[]>;
  getTimeline(id: string): Promise<Timeline>;
  getOtherAnswers?(id: string, year: number): Promise<OtherAnswer[]>;
}

/** 单文件离线版 > 静态部署（预导出的 JSON）> VITE_API_MODE=mock 示例数据 > 本地服务端 */
const portableApi = loadPortableApi();
const staticApi = loadStaticApi();
export const isMock = !portableApi && !staticApi && import.meta.env.VITE_API_MODE === 'mock';
export const api: Api = portableApi ?? staticApi ?? (isMock ? mockApi : httpApi);
