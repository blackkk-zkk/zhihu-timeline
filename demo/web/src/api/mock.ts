import type { Api } from './index';
import { summaries, timelines } from '../mock/data';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 示例模式（VITE_API_MODE=mock）：不连服务端，用 mock/data 里的示例话题 */
export const mockApi: Api = {
  async listTopics() {
    await wait(200);
    return summaries;
  },
  async getTimeline(id) {
    await wait(300);
    const t = timelines[id];
    if (!t) throw new Error('示例数据里没有这个话题');
    return t;
  },
};
