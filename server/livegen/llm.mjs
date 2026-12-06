// 实时生成 · 模型调用：DeepSeek 为主，智谱 GLM 备用（两者都是 OpenAI 兼容接口），按 token 记账，超预算即停。
// 密钥、模型名和价格都从环境变量读，不写进代码：
//   LIVEGEN_DEEPSEEK_KEY  LIVEGEN_DEEPSEEK_BASE（默认 https://api.deepseek.com）  LIVEGEN_DEEPSEEK_MODEL（默认 deepseek-flash）
//   LIVEGEN_GLM_KEY       LIVEGEN_GLM_BASE（默认 https://open.bigmodel.cn/api/paas/v4）  LIVEGEN_GLM_MODEL（必须填，如 glm-5.3）
//   价格（元 / 百万 token），按官网价格核对后可覆盖：
//   LIVEGEN_DEEPSEEK_PRICE_IN / _OUT（默认 2 / 8，按高峰时段计）  LIVEGEN_GLM_PRICE_IN / _OUT（默认 8 / 28）
//   LIVEGEN_JOB_YUAN：单次生成的花费上限（默认 2 元）；全站每天的上限在 Ledger（LIVEGEN_DAILY_YUAN）。
//   LIVEGEN_THINKING：默认 disabled，请求里带 thinking: { type: 'disabled' } 关掉推理模式（DeepSeek 和智谱都认这个参数）；
//   接口不认这个参数（HTTP 400）时自动去掉重发。设为 omit 则不带。
//
// 推理模式的坑（实测）：新模型默认先「思考」，思考的 token 也算在 max_tokens 里，1,200 的额度会被思考用光，
// 正文只剩半截 JSON。对策有三层：① 关掉推理；② 关不掉时，按回包里的 reasoning_tokens 给后续请求加额度；
// ③ 回包被截断（finish_reason=length）时，加倍额度重试。
//
// 预算护栏：每次请求发出前，先按「提示词字数 × 1 token + maxTokens 全部用满」预留最坏情况的花费，
// 单次生成和全站当天两本账都放得下才发；回包后按实际 usage 结算、退回多预留的部分。
// 这样并发的几个请求、重试和换备用模型都算在预留里，不会出现「都检查通过、合起来超支」。
// 请求超时或网络中断时不知道对方是否计费，按预留额全额记账（宁可多记）；明确的 HTTP 错误不计费。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export class BudgetError extends Error {
  name = 'BudgetError';
}

const MAX_OUTPUT = 10000; // 单次请求输出 token 的硬上限（含推理）

/** 从模型回复里取出 JSON：去掉代码块围栏；前后有多余文字时取第一个 { 到最后一个 } */
export function parseJson(text) {
  const body = String(text).trim().replace(/^```(?:json)?\s*|\s*```$/gu, '');
  try {
    return JSON.parse(body);
  } catch (error) {
    const from = body.indexOf('{');
    const to = body.lastIndexOf('}');
    if (from < 0 || to <= from) throw error;
    return JSON.parse(body.slice(from, to + 1));
  }
}

const num = (v, fallback) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : fallback);

function providers(env = process.env) {
  const list = [];
  if (env.LIVEGEN_DEEPSEEK_KEY) {
    list.push({
      name: 'deepseek', key: env.LIVEGEN_DEEPSEEK_KEY, base: env.LIVEGEN_DEEPSEEK_BASE ?? 'https://api.deepseek.com', model: env.LIVEGEN_DEEPSEEK_MODEL ?? 'deepseek-flash',
      priceIn: num(env.LIVEGEN_DEEPSEEK_PRICE_IN, 2), priceOut: num(env.LIVEGEN_DEEPSEEK_PRICE_OUT, 8),
    });
  }
  if (env.LIVEGEN_GLM_KEY && env.LIVEGEN_GLM_MODEL) {
    list.push({
      name: 'glm', key: env.LIVEGEN_GLM_KEY, base: env.LIVEGEN_GLM_BASE ?? 'https://open.bigmodel.cn/api/paas/v4', model: env.LIVEGEN_GLM_MODEL,
      priceIn: num(env.LIVEGEN_GLM_PRICE_IN, 8), priceOut: num(env.LIVEGEN_GLM_PRICE_OUT, 28),
    });
  }
  return list;
}

/** 全站每日花费账本（按北京时间的日期）：已花的存在一个小 JSON 文件里，在途请求的预留只在内存里 */
export class Ledger {
  #reserved = 0;
  constructor(path, dailyLimitYuan) {
    this.path = path;
    this.limit = dailyLimitYuan;
  }
  #read() {
    const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    const data = existsSync(this.path) ? JSON.parse(readFileSync(this.path, 'utf8')) : {};
    return { today, data, spent: data[today] ?? 0 };
  }
  spentToday() {
    return this.#read().spent;
  }
  remaining() {
    return Math.max(0, this.limit - this.spentToday() - this.#reserved);
  }
  /** 预留一笔；放不下就抛 BudgetError */
  reserve(yuan) {
    if (this.spentToday() + this.#reserved + yuan > this.limit) throw new BudgetError('今天的生成预算已经用完');
    this.#reserved += yuan;
  }
  /** 结算一笔预留：退回预留，记上实际花费 */
  settle(reservedYuan, actualYuan) {
    this.#reserved = Math.max(0, this.#reserved - reservedYuan);
    if (actualYuan > 0) this.add(actualYuan);
  }
  add(yuan) {
    const { today, data, spent } = this.#read();
    data[today] = Math.round((spent + yuan) * 1e6) / 1e6;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(data));
  }
}

/**
 * 建一个调用器（每次生成一个）：call({ system, user, maxTokens }) → 解析好的 JSON 对象。
 * - 先用 DeepSeek，失败（网络、限流、5xx、JSON 解析失败）重试一次，再换 GLM；预算不够时不重试、不换，直接抛 BudgetError
 * - 本次生成的花费到 maxJobYuan、token 到 maxJobTokens，或全站当天花费到上限，都抛 BudgetError
 */
export function createLLM({ env = process.env, ledger, maxJobTokens = 600_000, maxJobYuan = num(env.LIVEGEN_JOB_YUAN, 2), fetchImpl = fetch, retryDelayMs = 800 } = {}) {
  const list = providers(env);
  const thinking = env.LIVEGEN_THINKING ?? 'disabled';
  const usage = { prompt: 0, completion: 0, reasoning: 0, calls: 0, truncated: 0, yuan: 0, provider: {}, thinkingParamRejected: [] };
  let jobReserved = 0;

  function reserve(yuan) {
    if (usage.yuan + jobReserved + yuan > maxJobYuan) throw new BudgetError('本次生成的花费已到上限');
    ledger?.reserve(yuan);
    jobReserved += yuan;
  }
  function settle(reservedYuan, actualYuan) {
    jobReserved = Math.max(0, jobReserved - reservedYuan);
    usage.yuan += actualYuan;
    ledger?.settle(reservedYuan, actualYuan);
  }

  async function once(p, { system, user, maxTokens }) {
    const cost = (inTok, outTok) => (inTok * p.priceIn + outTok * p.priceOut) / 1e6;
    const limit = Math.min(MAX_OUTPUT, maxTokens + (p.headroom ?? 0)); // headroom：推理关不掉时给思考留的额度
    const worst = cost([...system].length + [...user].length, limit); // 中文约 1 字 1 token 以内，按上限估
    reserve(worst);
    const withThinking = thinking === 'disabled' && !p.noThinkingParam;
    let res;
    try {
      res = await fetchImpl(`${p.base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.key}` },
        body: JSON.stringify({
          model: p.model,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          response_format: { type: 'json_object' },
          temperature: 0.2,
          max_tokens: limit,
          ...(withThinking ? { thinking: { type: 'disabled' } } : {}),
        }),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (error) {
      settle(worst, worst); // 超时或断网：不知道是否计费，按最坏情况记
      throw error;
    }
    if (!res.ok) {
      settle(worst, 0);
      if (res.status === 400 && withThinking) {
        p.noThinkingParam = true; // 这个接口不认 thinking 参数：以后不带，立刻重发一次
        usage.thinkingParamRejected.push(p.name);
        p.headroom = Math.max(p.headroom ?? 0, 3000); // 推理关不掉：从一开始就给思考留足额度
        return once(p, { system, user, maxTokens });
      }
      throw new Error(`${p.name} HTTP ${res.status}`);
    }
    let body;
    try {
      body = await res.json();
    } catch (error) {
      settle(worst, worst);
      throw error;
    }
    const u = body.usage ?? {};
    const actual = u.prompt_tokens === undefined && u.completion_tokens === undefined ? worst : cost(u.prompt_tokens ?? 0, u.completion_tokens ?? 0);
    settle(worst, actual);
    usage.prompt += u.prompt_tokens ?? 0;
    usage.completion += u.completion_tokens ?? 0;
    usage.calls += 1;
    usage.provider[p.name] = (usage.provider[p.name] ?? 0) + 1;
    const reasoning = u.completion_tokens_details?.reasoning_tokens ?? 0;
    usage.reasoning += reasoning;
    if (reasoning > 0) p.headroom = Math.min(4000, Math.max(p.headroom ?? 0, Math.round(reasoning * 1.5)));
    const choice = body.choices?.[0];
    if (choice?.finish_reason === 'length') usage.truncated += 1;
    if (choice?.finish_reason === 'length') throw Object.assign(new Error(`${p.name} 输出被截断`), { name: 'LengthError' });
    return parseJson(choice?.message?.content ?? '');
  }

  async function call(req) {
    if (!list.length) throw new Error('没有可用的模型密钥（LIVEGEN_DEEPSEEK_KEY / LIVEGEN_GLM_KEY）');
    if (usage.prompt + usage.completion > maxJobTokens) throw new BudgetError('本次生成的 token 用量已到上限');
    let last;
    for (const p of list) {
      let maxTokens = req.maxTokens;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          return await once(p, { ...req, maxTokens });
        } catch (error) {
          if (error.name === 'BudgetError') throw error;
          last = error;
          if (error.name === 'LengthError') maxTokens = Math.min(MAX_OUTPUT, maxTokens * 2 + 1000); // 被截断：加倍额度再来
          else await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
        }
      }
    }
    throw last;
  }

  return { call, usage, available: list.map((p) => p.name) };
}
