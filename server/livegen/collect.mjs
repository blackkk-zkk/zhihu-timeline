// 实时生成 · 第 1 步：采集一道题的回答样本。
// 主要来源是「回答列表」接口：每页 50 条，按知乎默认排序（靠前的是高赞、优质回答），只给链接和摘要，
// 发布时间由回答编号推算（dating.mjs）。再用少量搜索补样本少的年份，搜到的回答带准确时间、赞同数和更长的正文。
// （实测只靠搜索行不通：十几次搜索只能搜到一两条同一道题下的回答。）
// 额度：回答列表扣「问题发现」（每天 100 次），搜索扣「知乎搜索」（每天 5,000 次）。
// 接口通过知乎命令行工具调用，路径由环境变量 ZHIHU_CLI 给出，凭证由该工具自己读环境变量，本模块不接触凭证。
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { dateAnswer } from './dating.mjs';

const run = promisify(execFile);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
// 这些返回码表示额度用尽或被限流：立即停止，不再消耗
export const STOP_CODES = new Set([20001, 30001, 30002, 30003]);

export const answerIds = (url) => /^https:\/\/www\.zhihu\.com\/question\/(\d+)\/answer\/(\d+)(?:[/?#]|$)/u.exec(url ?? '')?.slice(1);
export const questionIdOf = (url) => /zhihu\.com\/question\/(\d+)/u.exec(url ?? '')?.[1];
export const yearInChina = (seconds) => new Date((seconds + 28800) * 1000).getUTCFullYear();
const seconds = (v) => {
  const n = typeof v === 'number' ? v : Date.parse(v) / 1000;
  return Number.isFinite(n) && n > 1.29e9 && n < Date.now() / 1000 + 86400 ? Math.round(n) : null;
};
const count = (v) => (Number.isSafeInteger(Number(v)) && Number(v) >= 0 ? Number(v) : null);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
/** 搜索结果的正文带高亮标签（如 <em>关键词</em>）和 HTML 实体：去掉标签、还原实体，摘句才能逐字对上 */
export const plainText = (v) => String(v ?? '')
  .replace(/<\/?[a-zA-Z][^>]*>/gu, '')
  .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/gu, (_, k) => ENTITIES[k])
  .replace(/[ \t]+/gu, ' ')
  .trim();

const beijingDay = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

/**
 * 从环境变量读知乎凭证，可以配多条轮着用：ZHIHU_ACCESS_SECRETS（多条，用英文逗号或换行分隔）优先；
 * 没有就读 ZHIHU_ACCESS_SECRET（单条，也可以写多条）。每条凭证各有各的每日额度。
 */
export function zhihuSecrets(env = process.env) {
  return [...new Set(String(env.ZHIHU_ACCESS_SECRETS || env.ZHIHU_ACCESS_SECRET || '').split(/[\s,，;；]+/u).filter(Boolean))];
}

/**
 * 多条知乎凭证的调度：记每条凭证今天读了几页回答列表（「问题发现」每条每天 100 次，这里按 perKeyDaily 留余量），
 * 新任务开始时换到剩余最多的那条；某条凭证失效、额度用完或被限流时，停用一段时间并换下一条。
 * 只按序号（第 1 条、第 2 条……）记账和写日志，凭证本身不落盘、不进日志。
 * @param {{ secrets?: string[], path?: string, perKeyDaily?: number }} o  path：计数文件；不给就只记在内存里
 */
export function zhihuKeys({ secrets = [], path, perKeyDaily = 90 } = {}) {
  const n = Math.max(1, secrets.length); // 没配凭证时也当成 1 条：命令行工具会自己报「没有凭证」
  const pausedUntil = new Array(n).fill(0);
  let active = 0;
  let memory = {};
  const read = () => {
    const today = beijingDay();
    const data = path ? (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}) : memory;
    const row = Array.isArray(data[today]) ? data[today] : [];
    return { today, used: Array.from({ length: n }, (_, i) => Number(row[i]) || 0) };
  };
  const write = (today, used) => {
    if (!path) memory = { [today]: used };
    else {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify({ [today]: used }));
    }
  };
  const usable = (i) => pausedUntil[i] <= Date.now();
  const left = (i, used) => (usable(i) ? Math.max(0, perKeyDaily - used[i]) : 0);
  const richest = (used) => {
    let pick = -1;
    for (let i = 0; i < n; i++) if (left(i, used) > 0 && (pick < 0 || left(i, used) > left(pick, used))) pick = i;
    return pick;
  };
  const pagesLeft = () => {
    const { used } = read();
    return used.reduce((sum, _, i) => sum + left(i, used), 0);
  };
  return {
    count: n,
    active: () => active,
    secret: () => secrets[active],
    /** 新任务开始：换到今天剩余额度最多的那条凭证 */
    pick() {
      const i = richest(read().used);
      if (i >= 0) active = i;
      return i >= 0;
    },
    /** 当前这条不能用了：凭证无效停用一天，额度用完或被限流停用十分钟；换到另一条能用的。返回有没有换成 */
    fail(code) {
      pausedUntil[active] = Date.now() + (code === 20001 ? 24 * 3600e3 : 10 * 60e3);
      const { used } = read();
      const next = richest(used) >= 0 ? richest(used) : [...Array(n).keys()].find(usable);
      if (next === undefined || next < 0) return false;
      active = next;
      return true;
    },
    pagesLeft,
    /** 给采集用的额度接口（和 dailyQuota 同一个形状）：读一页回答列表记一次，当前凭证今天读满了就换一条 */
    quota: {
      remaining: pagesLeft,
      take() {
        const { today, used } = read();
        if (left(active, used) <= 0) {
          const i = richest(used);
          if (i < 0) throw new Error('今天全站读取知乎回答的额度用完了，明天再来。已经生成的题可以直接打开。');
          active = i;
        }
        used[active]++;
        write(today, used);
      },
    },
    /** 各条凭证今天的情况（自检用）：只有序号、剩余页数、是否停用 */
    status() {
      const { used } = read();
      return used.map((u, i) => ({ index: i + 1, listPagesLeftToday: Math.max(0, perKeyDaily - u), paused: !usable(i) }));
    },
  };
}

/** 调命令行工具一次，把输出解析成 { code, data, message }；工具自己报错时 code 为 null，并带 error: { code, message } */
async function execCli(cliPath, args, secret) {
  const parse = (stdout) => {
    const body = JSON.parse(stdout);
    // 工具自己的错误长这样：{"ok":false,"error":{"code":"KEYCHAIN_UNAVAILABLE","message":"…"}}
    if (body?.ok === false && body.error) return { code: null, data: null, error: { code: String(body.error.code ?? 'CLI_ERROR'), message: String(body.error.message ?? '') } };
    return { code: body.Code, data: body.Data, message: body.Message };
  };
  const env = secret ? { ...process.env, ZHIHU_ACCESS_SECRET: secret } : process.env;
  try {
    const { stdout } = await run(cliPath, [...args, '--timeout', '12s'], { encoding: 'utf8', maxBuffer: 5_000_000, timeout: 15000, windowsHide: true, env });
    return parse(stdout);
  } catch (error) {
    try {
      return parse(error.stdout);
    } catch {
      return { code: null, data: null, error: { code: 'EXEC', message: String(error.code ?? error.message ?? '').slice(0, 80) } };
    }
  }
}

/**
 * 知乎接口的调用函数：cli(args) → { code, data, message }。
 * 配了多条凭证（keys）时，碰到「凭证无效 / 额度用完 / 被限流」的返回码会自动换下一条重试，全都不行才把失败交回去。
 * cli 可以整个替换成测试用的假函数；exec 可以只替换「真正去调命令行工具」那一步。
 */
export function zhihuCli(cliPath, { gapMs = 240, keys = zhihuKeys(), exec } = {}) {
  const once = exec ?? ((secret, args) => execCli(cliPath, args, secret));
  return async (args) => {
    await delay(gapMs);
    if (!cliPath && !exec) return { code: null, data: null, error: { code: 'NO_CLI', message: '没有设置 ZHIHU_CLI' } };
    const started = Date.now();
    let res;
    for (let tries = 0; tries < keys.count; tries++) {
      res = await once(keys.secret(), args);
      if (!STOP_CODES.has(res.code)) break;
      const from = keys.active() + 1;
      if (!keys.fail(res.code)) break;
      console.error(`第 ${from} 条知乎凭证暂时不能用（返回码 ${res.code}），换到第 ${keys.active() + 1} 条`);
    }
    // 失败的调用写一行日志（命令名、返回码、用时；不含凭证和正文），方便在云托管日志里定位
    if (res.code !== 0) console.error(`知乎接口调用失败：${args[0]} ${args[1]} → ${res.error ? `工具报错 ${res.error.code} ${res.error.message}` : `返回码 ${res.code} ${res.message ?? ''}`}（${Date.now() - started} 毫秒）`);
    return res;
  };
}

/** 把一次失败的调用说成人话，报错时直接给用户看 */
export function explainFailure(res) {
  if (res?.error) {
    if (res.error.code === 'KEYCHAIN_UNAVAILABLE') return '后端没有配置知乎凭证（环境变量 ZHIHU_ACCESS_SECRET 没有生效）';
    if (res.error.code === 'NO_CLI' || res.error.code === 'EXEC') return `后端的知乎命令行工具无法运行（${res.error.message || res.error.code}）`;
    return `知乎命令行工具报错（${res.error.code}${res.error.message ? `：${res.error.message}` : ''}）`;
  }
  if (res?.code === 20001) return '知乎凭证无效（接口返回 Authorization failed），请检查 ZHIHU_ACCESS_SECRET 是否填对';
  if (STOP_CODES.has(res?.code)) return `知乎接口的额度用完了或者被限流（返回码 ${res.code}）`;
  return `知乎接口返回 ${res?.code ?? '空'}${res?.message ? `：${res.message}` : ''}`;
}

/**
 * 自检：命令行工具能不能跑、每条凭证有没有生效、从这台机器能不能真的调通知乎接口。
 * 探测用的是「查询额度」命令，它只读用量，不消耗任何额度。
 * 只返回状态、返回码和工具给出的提示语，不返回凭证的任何片段，也不返回接口的数据。
 * @param {string} cliPath
 * @param {string[]} [secrets] 多条凭证时逐条检查；不给就检查环境里那一条
 * @returns {{ cli: 'ok'|'failed', version?: string, rootCerts?: string, keys?: { index: number, credential: string, probe: object }[], credential: string, probe?: object, detail?: string }}
 */
export async function checkZhihu(cliPath, secrets = []) {
  if (!cliPath) return { cli: 'failed', credential: 'unknown', detail: '没有设置 ZHIHU_CLI' };
  const call = async (args, secret) => {
    const started = Date.now();
    let body;
    let exit = 0;
    try {
      body = JSON.parse((await run(cliPath, args, { encoding: 'utf8', timeout: 20000, windowsHide: true, env: secret ? { ...process.env, ZHIHU_ACCESS_SECRET: secret } : process.env })).stdout);
    } catch (error) {
      exit = error.code ?? null;
      try {
        body = JSON.parse(error.stdout);
      } catch {
        body = { failed: String(error.code ?? error.message ?? '').slice(0, 80) };
      }
    }
    return { body, exit, ms: Date.now() - started };
  };
  const version = await call(['version']);
  if (version.body.failed || !version.body.version) return { cli: 'failed', credential: 'unknown', detail: version.body.failed ?? '读不到版本号' };
  // 系统根证书在不在（Linux）：命令行工具靠它验证知乎的 HTTPS 证书，缺了就会 NETWORK_ERROR
  const certFile = process.env.SSL_CERT_FILE ?? '/etc/ssl/certs/ca-certificates.crt';
  const rootCerts = process.platform !== 'linux' ? 'not_checked' : existsSync(certFile) && statSync(certFile).size > 0 ? 'present' : 'missing';
  const keys = [];
  for (const [i, secret] of (secrets.length ? secrets : [undefined]).entries()) {
    const auth = (await call(['auth', 'status', '--verify', '--timeout', '12s'], secret)).body;
    let credential = auth.environment_set === false ? 'not_set' : auth.verification === 'valid' ? 'valid' : auth.verification === 'invalid' ? 'invalid' : 'unknown';
    // 真实调一次接口：区分「工具自己报错（没凭证、连不上网）」和「知乎返回了错误码（凭证无效、被限制）」
    const quota = await call(['quota', '--timeout', '12s'], secret);
    const probe = {
      command: 'quota', ms: quota.ms, exit: quota.exit,
      code: typeof quota.body.Code === 'number' ? quota.body.Code : null,
      message: quota.body.Message ? String(quota.body.Message).slice(0, 120) : undefined,
      error: quota.body.error ? `${quota.body.error.code}：${String(quota.body.error.message ?? '').slice(0, 120)}` : quota.body.failed,
    };
    // 连不上知乎时，工具的凭证验证也会报「无效」，那不算数；接口调通了就算有效
    if (String(probe.error ?? '').startsWith('NETWORK_ERROR') && credential !== 'not_set') credential = 'unknown';
    if (probe.code === 0) credential = 'valid';
    keys.push({ index: i + 1, credential, probe });
  }
  return { cli: 'ok', version: version.body.version, rootCerts, keys, credential: keys[0].credential, probe: keys[0].probe };
}

/** 去掉搜索接口和浏览器标签页标题里带的「 - 知乎」后缀和「(3 封私信)」前缀 */
export const cleanTitle = (s) => String(s ?? '').replace(/\s*[-–—_|·]\s*知乎\s*$/u, '').replace(/^[（(]\s*\d+\s*(?:封私信|条消息)[^)）]*[)）]\s*/u, '').trim();
const normTitle = (s) => [...String(s ?? '')].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).join('').toLowerCase();
/** 两个标题有多像（0 到 1）：按相邻两个字的重合比例算 */
export function titleSimilarity(a, b) {
  const [x, y] = [normTitle(a), normTitle(b)];
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const grams = (t) => {
    const m = new Map();
    for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const [gx, gy] = [grams(x), grams(y)];
  let hit = 0;
  for (const [g, n] of gx) hit += Math.min(n, gy.get(g) ?? 0);
  return (2 * hit) / (x.length - 1 + y.length - 1);
}

/**
 * 由标题找到这道题：搜一次标题，在结果里找「回答所属问题的标题」和输入最像的那道题。
 * 知乎没有「按标题或链接取问题信息」的接口，所以只能这样找；找到后用知乎上的原标题。
 * @returns {{ questionId: string, title: string }}
 */
export async function resolveQuestion(title, { cli }) {
  const res = await cli(['search', 'zhihu', '--query', title, '--count', '10']);
  if (res.code !== 0) throw new Error(`没能在知乎上搜索这道题：${explainFailure(res)}`);
  const found = new Map();
  for (const item of Array.isArray(res.data?.Items) ? res.data.Items : []) {
    const questionId = questionIdOf(item.Url);
    if (!questionId) continue;
    const itemTitle = cleanTitle(plainText(item.Title));
    const score = titleSimilarity(title, itemTitle);
    const row = found.get(questionId) ?? { questionId, n: 0, title: '', score: 0 };
    row.n++;
    if (score > row.score || !row.title) Object.assign(row, { title: itemTitle || row.title, score: Math.max(score, row.score) });
    found.set(questionId, row);
  }
  const best = [...found.values()].sort((a, b) => b.score - a.score || b.n - a.n)[0];
  const hint = '请检查标题是否完整，最好从知乎问题页复制';
  if (!best) throw new Error(`在知乎上没有搜到这道题。${hint}`);
  // 接口给了标题就按标题相似度认；没给标题时，至少要有两条回答指向同一道题
  const hasTitles = [...found.values()].some((r) => r.title);
  if (hasTitles ? best.score < 0.6 : best.n < 2) throw new Error(`没有找到标题一致的问题${best.title ? `，最接近的是「${best.title.slice(0, 40)}」` : ''}。${hint}`);
  return { questionId: best.questionId, title: best.title && best.score >= 0.6 ? best.title : title };
}

/** 每天的次数上限（按北京时间的日期），存在一个小 JSON 文件里。take 记一次，满了就抛出 fullMessage；refund 退回一次 */
export function dailyQuota(path, limit, fullMessage = '今天读取回答列表的额度已经用完，明天再来，或者先看看已经生成的题') {
  const read = () => {
    const today = beijingDay();
    const data = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
    return { today, used: Number(data[today]) || 0 };
  };
  const write = (today, used) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ [today]: used }));
  };
  return {
    limit,
    remaining: () => Math.max(0, limit - read().used),
    take() {
      const { today, used } = read();
      if (used >= limit) throw new Error(fullMessage);
      write(today, used + 1);
    },
    refund() {
      const { today, used } = read();
      if (used > 0) write(today, used - 1);
    },
  };
}

/**
 * 读一道题的回答列表，最多 pages 页（每页 50 条）。
 * @returns {{ rows: { id: string, text: string, rank: number }[], total: number|null, calls: number, stopped: number|null }}
 */
export async function listAnswers(questionId, { cli, pages = 4, quota, onPage = () => {} }) {
  const url = `https://www.zhihu.com/question/${questionId}`;
  const rows = [];
  const seen = new Set();
  let offset = 0;
  let total = null;
  let calls = 0;
  let stopped = null;
  for (let page = 0; page < pages; page++) {
    let res;
    // 今天的列表额度用完：一页都没读到就报错；已经读到一些就用已有的继续
    if (quota && quota.remaining() <= 0) {
      if (!rows.length) quota.take();
      stopped = 'quota';
      break;
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt && quota && quota.remaining() <= 0) break;
      quota?.take();
      calls++;
      res = await cli(['question', 'answers', '--question-url', url, '--limit', '50', '--offset', String(offset)]);
      if (res.code !== null && res.code !== 90001) break; // 超时或临时错误重试一次
    }
    // 第一页就失败：把具体原因告诉用户（没配凭证、凭证无效、额度用完……）；后面的页失败就用已读到的继续
    if (res.code !== 0 && page === 0) throw new Error(`读不到这道题的回答列表：${explainFailure(res)}`);
    if (STOP_CODES.has(res.code)) {
      stopped = res.code;
      break;
    }
    if (res.code !== 0) break;
    const items = Array.isArray(res.data?.Items) ? res.data.Items : [];
    total ??= count(res.data?.Paging?.Totals);
    const pageRows = [];
    for (const item of items) {
      const ids = answerIds(item.Url);
      if (!ids || ids[0] !== questionId || seen.has(ids[1])) continue;
      seen.add(ids[1]);
      pageRows.push({ id: ids[1], text: plainText(item.Summary), rank: rows.length + pageRows.length + 1 });
    }
    rows.push(...pageRows);
    onPage({ page: page + 1, rows: pageRows, total });
    const next = Number(res.data?.Paging?.NextOffset);
    if (res.data?.Paging?.IsEnd === true || !items.length) break;
    offset = Number.isSafeInteger(next) && next > offset ? next : offset + 50;
  }
  return { rows, total, calls, stopped };
}

/**
 * 采集一道题：
 * 1. 读回答列表的前几页，时间由回答编号推算（标为「推算」）；摘要不足 minChars 个字的不收。
 * 2. 再搜索：先搜题目原文，再按「题目 + 年份」从新到旧搜样本不足 perYear 条的年份。搜到的同题回答带准确时间、
 *    赞同数和更长的正文：已在列表里的就补上这些信息，不在的加进来。
 * @param {{ questionId: string, title: string, fromYear?: number }} q
 * @param {{ cli: Function, pages?: number, searchBudget?: number, perYear?: number, minChars?: number, quota?: object, toYear?: number, onProgress?: Function }} opts
 */
export async function collectQuestion(q, { cli, pages = 4, searchBudget = 8, perYear = 15, minChars = 20, quota, toYear = yearInChina(Date.now() / 1000), onProgress = () => {} }) {
  const answers = new Map();
  const byYear = () => {
    const m = new Map();
    for (const a of answers.values()) m.set(a.year, (m.get(a.year) ?? 0) + 1);
    return m;
  };
  const report = (label, fresh, extra = {}) => onProgress({ stage: 'collect', calls: listCalls + searchCalls, label, fresh, total: answers.size, byYear: Object.fromEntries(byYear()), questionTotal, ...extra });
  let listCalls = 0;
  let searchCalls = 0;
  let questionTotal = null;
  let undated = 0;

  // 1. 回答列表：每读完一页就把这一页的回答放进来，进度页的年份柱子跟着长
  const list = await listAnswers(q.questionId, {
    cli, pages, quota,
    onPage: ({ page, rows, total }) => {
      listCalls = page;
      questionTotal = total;
      let fresh = 0;
      for (const row of rows) {
        if ([...row.text].length < minChars) continue;
        const date = dateAnswer(row.id);
        if (!date) {
          undated++;
          continue;
        }
        answers.set(row.id, { id: row.id, rank: row.rank, createdAt: null, editedAt: null, approxAt: date.at, year: date.year, dateSource: 'estimated', voteup: null, text: row.text });
        fresh++;
      }
      report(`回答列表第 ${page} 页`, fresh);
    },
  });
  listCalls = list.calls;
  questionTotal = list.total;
  let stopped = list.stopped;

  // 2. 搜索补充
  const fromYear = q.fromYear ?? (answers.size ? Math.min(...[...answers.values()].map((a) => a.year)) : 2011);
  const queries = [q.title];
  for (let y = toYear; y >= fromYear; y--) queries.push(`${q.title} ${y}年`);
  let emptyStreak = 0; // 连续几个年份没搜到新回答
  for (const query of queries) {
    if (searchCalls >= searchBudget || stopped) break;
    const year = Number(/ (\d{4})年$/u.exec(query)?.[1]);
    if (year && (byYear().get(year) ?? 0) >= perYear) continue;
    if (year && emptyStreak >= 3) break;
    searchCalls++;
    const { code, data } = await cli(['search', 'zhihu', '--query', query, '--count', '10']);
    if (STOP_CODES.has(code)) {
      stopped = code;
      break;
    }
    let fresh = 0;
    for (const item of Array.isArray(data?.Items) ? data.Items : []) {
      const ids = answerIds(item.Url);
      const createdAt = seconds(item.CreateTime);
      if (!ids || ids[0] !== q.questionId || !createdAt) continue;
      const text = plainText(item.ContentText);
      const known = answers.get(ids[1]);
      if (!known && [...text].length < minChars) continue;
      if (!known) fresh++;
      answers.set(ids[1], {
        id: ids[1], rank: known?.rank ?? null, createdAt, editedAt: seconds(item.EditTime), year: yearInChina(createdAt), dateSource: 'created',
        voteup: count(item.VoteUpCount), text: known && [...known.text].length >= [...text].length ? known.text : text,
      });
    }
    if (year) emptyStreak = fresh ? 0 : emptyStreak + 1;
    report(`搜索「${query}」`, fresh);
  }
  return {
    questionId: q.questionId,
    answers: [...answers.values()].sort((a, b) => (a.createdAt ?? a.approxAt) - (b.createdAt ?? b.approxAt)),
    questionTotal,
    listed: list.rows.length,
    undated,
    calls: listCalls + searchCalls,
    listCalls,
    searchCalls,
    stopped,
  };
}
