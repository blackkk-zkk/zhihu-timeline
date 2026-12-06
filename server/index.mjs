import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { timelines, topicSummaries } from './timeline.mjs';
import { createGenerator } from './livegen/job.mjs';
import { createLLM, Ledger } from './livegen/llm.mjs';
import { checkZhihu, dailyQuota, zhihuCli, zhihuKeys, zhihuSecrets } from './livegen/collect.mjs';
import { demoSteps } from './livegen/demo.mjs';

/**
 * 实时生成（可选）：LIVEGEN_MODE=live 时真的调知乎接口和模型；=demo 时用已整理的题模拟过程（本地开发用）；不设就关闭。
 * 其余配置：ZHIHU_CLI（知乎命令行工具路径）、LIVEGEN_DEEPSEEK_KEY / LIVEGEN_GLM_KEY 等（见 livegen/llm.mjs）、
 * LIVEGEN_DAILY_YUAN（全站每日模型花费上限，默认 20）、
 * LIVEGEN_DATA_DIR（生成结果目录）、LIVEGEN_ALLOW_ORIGIN（静态网站的域名，用于跨域）。
 * 知乎凭证：ZHIHU_ACCESS_SECRETS（多条用英文逗号分隔，轮着用）或 ZHIHU_ACCESS_SECRET（单条）。
 * 每日上限：LIVEGEN_PER_IP（每个访客，默认 5 道）、LIVEGEN_SITE_DAILY（全站，默认 50 道）、LIVEGEN_DAILY_YUAN（模型预算，默认 20 元）。
 * 采集：LIVEGEN_LIST_PAGES（每道题读几页回答列表，每页 50 条，默认 4）、LIVEGEN_LIST_DAILY（每条知乎凭证每天最多读几页，默认 90；
 * 知乎「问题发现」额度是每条每天 100 次）、LIVEGEN_SEARCH_BUDGET（每道题最多搜索几次，默认 8）。
 */
const mode = process.env.LIVEGEN_MODE;
const dataDir = process.env.LIVEGEN_DATA_DIR ?? fileURLToPath(new URL('./data/generated/', import.meta.url));
const ledger = new Ledger(`${dataDir}/ledger.json`, Number(process.env.LIVEGEN_DAILY_YUAN ?? 20));
// 每日上限（都按北京时间的日期重置；服务重启时计数清零）：
// - 每个访客（按 IP）每天能新生成 LIVEGEN_PER_IP 道，默认 5
// - 全站每天能新生成 LIVEGEN_SITE_DAILY 道，默认 50
// - 每条知乎凭证每天读 LIVEGEN_LIST_DAILY 页回答列表，默认 90（知乎「问题发现」每条每天 100 次）；多条凭证轮着用
// - 模型预算 LIVEGEN_DAILY_YUAN 元，默认 20
const perIpLimit = Math.max(1, Number(process.env.LIVEGEN_PER_IP ?? 5));
const perIp = new Map(); // 「北京日期/IP」→ 今天新建了几个生成任务
const siteQuota = dailyQuota(`${dataDir}/site-quota.json`, Math.max(1, Number(process.env.LIVEGEN_SITE_DAILY ?? 50)));
const listPages = Math.max(1, Number(process.env.LIVEGEN_LIST_PAGES ?? 4));
const secrets = zhihuSecrets();
const keys = zhihuKeys({ secrets, path: `${dataDir}/list-quota.json`, perKeyDaily: Number(process.env.LIVEGEN_LIST_DAILY ?? 90) });
const ipKey = (request) => `${new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)}/${String(request.headers['x-forwarded-for'] ?? request.socket.remoteAddress ?? '').split(',')[0].trim()}`;
// 任务没有真的生成（题目已有时间长河，或没找到题目）：访客和全站的名额都退回
const refund = (meta) => {
  if (!meta?.key) return;
  perIp.set(meta.key, Math.max(0, (perIp.get(meta.key) ?? 0) - 1));
  siteQuota.refund();
};
/** 今天全站还能生成几道新题：全站名额、知乎回答列表额度、模型预算（每道按 0.35 元算）三者取最小 */
const siteLeft = () => (mode === 'live' ? Math.max(0, Math.min(siteQuota.remaining(), Math.floor(keys.pagesLeft() / listPages), Math.floor(ledger.remaining() / 0.35))) : siteQuota.remaining());
/** 今天不能再生成新题的原因；能生成时返回 null。访客自己的名额和全站的名额分开说 */
function denyReason(key) {
  const tail = '已经生成的题可以直接打开。';
  if ((perIp.get(key) ?? 0) >= perIpLimit) return `你今天的生成名额用完了（每位访客每天 ${perIpLimit} 道），明天再来。${tail}`;
  if (siteQuota.remaining() <= 0) return `今天全站的生成名额用完了（全站每天 ${siteQuota.limit} 道），明天再来。${tail}`;
  if (mode === 'live' && keys.pagesLeft() < 1) return `今天全站读取知乎回答的额度用完了，明天再来。${tail}`;
  if (mode === 'live' && ledger.remaining() <= 0) return `今天全站的模型预算用完了，明天再来。${tail}`;
  return null;
}
const generator = mode === 'live'
  ? createGenerator({
      dataDir, cli: zhihuCli(process.env.ZHIHU_CLI, { keys }), makeLLM: () => createLLM({ ledger }),
      listPages,
      searchBudget: Number(process.env.LIVEGEN_SEARCH_BUDGET ?? 8),
      listQuota: keys.quota,
      onRefund: refund,
      onGenerate: () => keys.pick(), // 每道新题开始时换到今天额度最多的那条知乎凭证
      // 已整理的 26 道题直接打开整理好的那一页
      known: new Map([...timelines].map(([id, t]) => [t.topic.questions[0].id, { topicId: id, title: t.topic.title }])),
    })
  : mode === 'demo'
    ? createGenerator({ dataDir: `${dataDir}/demo`, makeLLM: () => ({ usage: { calls: 0, yuan: 0 } }), steps: demoSteps({ speed: Number(process.env.LIVEGEN_DEMO_SPEED ?? 1) }), onRefund: refund })
    : null;

/**
 * 自检（/api/livegen/check）：部署后打开这个地址，就能看到知乎命令行工具、知乎凭证、模型接口各自是否正常。
 * 只返回状态和提示，不返回任何密钥或凭证的片段。结果缓存一分钟。
 */
let lastCheck = null;
async function selfCheck() {
  if (lastCheck && Date.now() - lastCheck.at < 60_000) return lastCheck.body;
  const hints = [];
  let zhihu = null;
  let model = null;
  if (mode === 'live') {
    zhihu = await checkZhihu(process.env.ZHIHU_CLI, secrets);
    const usage = keys.status();
    if (zhihu.cli !== 'ok') hints.push(`知乎命令行工具跑不起来（${zhihu.detail ?? '原因不明'}）。`);
    else {
      const many = zhihu.keys.length > 1;
      let good = 0;
      for (const k of zhihu.keys) {
        Object.assign(k, usage[k.index - 1] ?? {});
        const name = many ? `第 ${k.index} 条知乎凭证` : '知乎凭证';
        const probe = k.probe;
        // 以真实探测的结果为准：断网时工具的凭证验证也会报「无效」
        if (k.credential === 'not_set') hints.push('容器里没有读到知乎凭证：检查环境变量 ZHIHU_ACCESS_SECRETS（或 ZHIHU_ACCESS_SECRET）的名字是否完全一致；改完要重新发布版本才生效。');
        else if (probe?.code === 0) good++;
        else if (probe?.code === 20001) hints.push(`${name}无效（知乎返回 Authorization failed）：检查是否复制完整、有没有多余的空格。`);
        else if (probe?.code !== null && probe?.code !== undefined) hints.push(`知乎接口拒绝了${name}从这台服务器发的请求（返回码 ${probe.code}${probe.message ? `：${probe.message}` : ''}）。如果它在自己电脑上能用，多半是额度用完，或知乎限制了云服务器的出口 IP。`);
        else if (zhihu.rootCerts === 'missing') hints.push(`知乎命令行工具连不上知乎（${probe?.error ?? '没有返回'}）：系统里没有 HTTPS 根证书。请用最新的后端包重新构建镜像。`);
        else hints.push(`用${name}连不上知乎（${probe?.error ?? '没有返回'}，用时 ${probe?.ms ?? '?'} 毫秒），而系统根证书是有的。如果下面模型接口正常，说明容器能上网，多半是知乎断开了这台服务器的连接。`);
      }
      if (many && good > 0 && good < zhihu.keys.length) hints.push(`${zhihu.keys.length} 条知乎凭证里有 ${good} 条可用，实时生成能跑，只是每天的额度少一些。`);
      zhihu.usableKeys = good;
    }
    const llm = createLLM({ ledger, maxJobYuan: 0.05 });
    model = { configured: llm.available, base: (() => { try { return new URL(process.env.LIVEGEN_DEEPSEEK_BASE ?? 'https://api.deepseek.com').host; } catch { return '地址格式不对'; } })(), name: process.env.LIVEGEN_DEEPSEEK_MODEL ?? 'deepseek-flash', reply: 'not_tested' };
    if (!llm.available.length) hints.push('没有读到模型密钥 LIVEGEN_DEEPSEEK_KEY。');
    else {
      try {
        await llm.call({ system: '只输出 JSON。', user: '输出 {"ok":true}', maxTokens: 50 });
        model.reply = 'ok';
      } catch (error) {
        model.reply = 'failed';
        hints.push(`模型接口调用失败（${String(error.message).slice(0, 80)}）：检查 LIVEGEN_DEEPSEEK_BASE、LIVEGEN_DEEPSEEK_MODEL 和密钥。`);
      }
    }
    if (!process.env.LIVEGEN_ALLOW_ORIGIN) hints.push('没有设置 LIVEGEN_ALLOW_ORIGIN：静态网站调用后端会被浏览器拦截。');
  }
  const body = {
    mode: mode ?? null, ok: mode === 'live' ? hints.length === 0 : null, hints: hints.length ? hints : ['一切正常。'],
    limits: { perVisitor: perIpLimit, siteDaily: siteQuota.limit, zhihuKeys: mode === 'live' ? keys.count : null, listPagesPerQuestion: listPages },
    siteLeftToday: siteLeft(),
    zhihu, model, allowOrigin: process.env.LIVEGEN_ALLOW_ORIGIN ?? null,
    listPagesLeftToday: mode === 'live' ? keys.pagesLeft() : null, yuanLeftToday: mode === 'live' ? Math.round(ledger.remaining() * 100) / 100 : null,
  };
  lastCheck = { at: Date.now(), body };
  return body;
}
async function readBody(request, limit = 4096) {
  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    body += chunk;
    if (body.length > limit) throw Object.assign(new Error('请求太长'), { status: 413 });
  }
  return body ? JSON.parse(body) : {};
}

const staticRoot = new URL('../demo/web/dist/', import.meta.url);
const staticTypes = new Map([
  ['html', 'text/html; charset=utf-8'],
  ['js', 'text/javascript; charset=utf-8'],
  ['css', 'text/css; charset=utf-8'],
  ['svg', 'image/svg+xml'],
]);

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors() });
  response.end(JSON.stringify(body));
}

function cors() {
  const origin = process.env.LIVEGEN_ALLOW_ORIGIN;
  return origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' } : {};
}

async function livegen(request, response, path) {
  if (path === '/api/livegen/check') return sendJson(response, 200, await selfCheck());
  if (path === '/api/livegen') {
    // 今天还能生成几道新题：这位访客自己的名额、全站的名额，分开给；generationsLeft 是两者里小的那个
    const visitorLeft = Math.max(0, perIpLimit - (perIp.get(ipKey(request)) ?? 0));
    const site = generator ? siteLeft() : 0;
    return sendJson(response, 200, {
      enabled: !!generator, mode: mode ?? null, remainingYuan: mode === 'live' ? Math.round(ledger.remaining() * 100) / 100 : null,
      limits: { perVisitor: perIpLimit, siteDaily: siteQuota.limit }, visitorLeft, siteLeft: site, generationsLeft: Math.min(visitorLeft, site),
    });
  }
  if (!generator) return sendJson(response, 404, { message: '实时生成没有开启。' });
  if (path === '/api/generated') return sendJson(response, 200, generator.recent());
  if (path.startsWith('/api/jobs/')) {
    const job = generator.job(path.slice('/api/jobs/'.length));
    return job ? sendJson(response, 200, job) : sendJson(response, 404, { message: '找不到这个生成任务。' });
  }
  if (path === '/api/generate' && request.method === 'POST') {
    const input = await readBody(request);
    const key = ipKey(request);
    // 打开已有的时间长河不占名额；新题要过访客和全站两道上限，没找到题目或题目已有时会退回名额
    const result = generator.submit({ title: input.title, url: input.url, meta: { key } }, { deny: denyReason(key) });
    if (result.fresh) {
      perIp.set(key, (perIp.get(key) ?? 0) + 1);
      siteQuota.take();
    }
    return sendJson(response, 200, { jobId: result.jobId, topicId: result.topicId });
  }
  return null;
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
      if (request.method === 'OPTIONS') {
        response.writeHead(204, cors());
        return response.end();
      }
      if (path === '/api/livegen' || path === '/api/livegen/check' || path === '/api/generate' || path === '/api/generated' || path.startsWith('/api/jobs/')) {
        const handled = await livegen(request, response, path);
        if (handled !== null) return;
      }
      if (request.method !== 'GET') return sendJson(response, 405, { message: '不支持这个请求。' });
      if (path === '/api/topics') return sendJson(response, 200, topicSummaries);
      if (path.startsWith('/api/topics/')) {
        const id = path.slice('/api/topics/'.length);
        const timeline = timelines.get(id) ?? generator?.store.get(id)?.timeline;
        if (timeline) return sendJson(response, 200, timeline);
        return sendJson(response, 404, { message: '找不到该话题。' });
      }
      if (await serveStatic(path, response)) return;
      return sendJson(response, 404, { message: '找不到此页面。' });
    } catch (error) {
      if (!response.headersSent) sendJson(response, error.status ?? 500, { message: error.status ? error.message : '服务暂时出错，请重试。' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? '4173');
  const host = process.env.HOST ?? '127.0.0.1'; // 云托管等容器部署时设 HOST=0.0.0.0
  createTimelineServer().listen(port, host, () => console.log(`知乎时间轴 http://${host}:${port}/`));
  // 实时生成开着时，启动后自检一次，结果写进日志（不含密钥）
  if (mode === 'live') selfCheck().then((r) => console.log(`实时生成自检：${r.hints.join(' ')}`), (e) => console.error(`实时生成自检出错：${e.message}`));
}
