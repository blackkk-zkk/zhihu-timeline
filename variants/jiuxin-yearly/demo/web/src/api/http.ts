import type { Api } from './index';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    // 后端约定：出错时返回 { message: '面向用户的一句话' }
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? `请求失败（${res.status}）`);
  }
  return res.json() as Promise<T>;
}

export const httpApi: Api = {
  listTopics: () => call('/topics'),
  getOtherAnswers: (id, year) => call(`/topics/${encodeURIComponent(id)}/years/${year}`),
  getTimeline: (id) => call(`/topics/${encodeURIComponent(id)}`),
};
