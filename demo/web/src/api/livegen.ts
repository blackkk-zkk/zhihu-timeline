import type { Timeline, TopicSummary } from '../types';

/**
 * 实时生成的接口。后端地址的来源，按顺序：
 * 1. 和本地服务端同源时直接走 /api；
 * 2. 静态部署时，index.html 里的 <meta name="zt-livegen-base" content="https://后端地址">（导出时写入）；
 * 3. 静态部署时，网站根目录的 livegen-config.json：{ "base": "https://后端地址" }。
 *    后端部署好以后只改这一个小文件即可，不用重新导出网站。
 * 都没有时，实时生成入口不显示。
 */
const clean = (v: unknown) => {
  const base = String(v ?? '').trim().replace(/\/$/u, '');
  return /^(?:https:\/\/|http:\/\/(?:127\.0\.0\.1|localhost)[:/])/u.test(base) ? base : '';
};
const metaBase = clean(document.querySelector<HTMLMetaElement>('meta[name="zt-livegen-base"]')?.content);
const isStatic = !!document.querySelector('meta[name="zt-static-data"], #offline-demo-data');

let basePromise: Promise<string> | null = null;
function resolveBase(): Promise<string> {
  basePromise ??=
    metaBase || !isStatic
      ? Promise.resolve(metaBase)
      : fetch('./livegen-config.json', { cache: 'no-store' })
          .then((res): Promise<{ base?: string }> => (res.ok ? res.json() : Promise.resolve({})))
          .then((config) => clean(config?.base))
          .catch(() => '');
  return basePromise;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const base = await resolveBase();
  const res = await fetch(`${base}/api${path}`, { headers: { 'Content-Type': 'application/json' }, ...init });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.message ?? `请求失败（${res.status}）`);
  return body as T;
}

export interface LivegenStatus {
  enabled: boolean;
  mode: 'live' | 'demo' | null;
  remainingYuan: number | null;
  limits?: { perVisitor: number; siteDaily: number }; // 每位访客、全站每天各能新生成几道
  visitorLeft?: number; // 这位访客今天还能生成几道
  siteLeft?: number; // 全站今天还能生成几道
  generationsLeft?: number | null; // 上面两个里小的那个
}
export interface JobEvent {
  at: number;
  stage: string;
  text: string;
  stance?: string;
}
export interface Job {
  id: string;
  questionId: string;
  title: string;
  state: 'queued' | 'running' | 'done' | 'failed';
  stage: string | null;
  stages: [string, string][];
  position?: number;
  topicId?: string;
  reused?: boolean; // 这道题已经有时间长河，没有重新生成
  error?: string;
  events: JobEvent[];
  progress: {
    collect?: { calls: number; total: number; byYear: Record<string, number>; questionTotal?: number | null };
    schema?: { shortTitle: string; stances: { key: string; label: string; tone: 'pos' | 'neg' | 'neutral' }[] };
    label?: { done: number; total: number; kept: number; excluded: number; byYear?: Record<string, Record<string, number>> }; // byYear：年份 → 立场 → 已标注条数
    review?: { done: number; total: number; agree: number; flipped: number; dropped: number };
  };
  startedAt?: number;
  finishedAt?: number;
}

export const livegen = {
  /** 静态部署且没配后端地址时，实时生成不可用 */
  status: async (): Promise<LivegenStatus> => {
    const off: LivegenStatus = { enabled: false, mode: null, remainingYuan: null };
    if (isStatic && !(await resolveBase())) return off;
    return call<LivegenStatus>('/livegen').catch(() => off);
  },
  generate: (input: { title: string; url?: string }) => call<{ jobId?: string; topicId?: string }>('/generate', { method: 'POST', body: JSON.stringify(input) }),
  job: (id: string) => call<Job>(`/jobs/${encodeURIComponent(id)}`),
  recent: () => call<TopicSummary[]>('/generated'),
  timeline: (id: string) => call<Timeline>(`/topics/${encodeURIComponent(id)}`),
};
