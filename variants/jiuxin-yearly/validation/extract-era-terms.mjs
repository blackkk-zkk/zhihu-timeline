import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const server = process.env.D4_SERVER_DIR
  ? pathToFileURL(resolve(process.env.D4_SERVER_DIR) + '/')
  : new URL('../server/', import.meta.url);
const { timelines } = await import(new URL('timeline.mjs', server));
const data = JSON.parse(readFileSync(new URL('data/expanded-samples.json', server), 'utf8'));
const captureDir = resolve(process.env.D4_CAPTURE_DIR ?? 'validation');
function read(name) {
  const path = resolve(captureDir, name);
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}
const ndjson = name => read(name).split(/\r?\n/u).filter(Boolean).map(JSON.parse);
const sources = new Map();
for (const [kind, rows] of [
  ['page', [...ndjson('time-machine-answer-pages.local.ndjson'), ...ndjson('bulk-answer-pages.local.ndjson')]],
  ['search', [
    ...ndjson('time-machine-case-expansion.local.ndjson'), ...ndjson('time-machine-case-enlargement.local.ndjson'),
    ...(JSON.parse(read('time-machine-case-research.local.json') || '{}').items ?? []),
    ...ndjson('d1-ranked-search.local.ndjson').flatMap(({ rows }) => rows),
    ...ndjson('bulk-dated-search.local.ndjson').flatMap(({ rows }) => rows),
  ]],
  ['full', ndjson('d2-full-text.local.ndjson')],
]) {
  for (const row of rows) {
    const text = kind === 'full' ? row.fullText : row.excerpt;
    if (!text?.trim()) continue;
    const key = `${row.questionId}/${row.id}`;
    const previous = sources.get(key);
    const isFull = kind === 'full';
    if (!previous || (isFull && previous.kind !== 'full')
      || (isFull === (previous.kind === 'full')
        && (text.length > previous.text.length || (text.length === previous.text.length && kind === 'search')))) {
      sources.set(key, { kind, text });
    }
  }
}

// Each term denotes a concrete product, practice, institution, or historical detail.
const lexicons = {
  chatgpt: `
    RLHF 人类反馈 强化学习 监督微调 奖励模型 预训练 指令微调 大模型 语言模型 对话模型 神经网络 训练语料
    GPT-3 GPT-4 GPT-5 搜索引擎 聊天机器人 搜索结果 上下文 多轮对话 意图理解 自监督 逻辑推理 常识推理
    指代消歧 语法错误 事实错误 瞎编 幻觉 安全性 可靠性 代码补全 写代码 代码生成 调试 编程 程序员
    新闻稿 研究报告 商业计划 基金申请 阅读报告 续写 小说 翻译 写作 写诗 藏头诗 周报 语音 语音助手
    API API调用 开源 闭源 免费版 付费版 免费体验 免费用户 注册 测试版 地区限制 预付费 试用 配额
    订阅 融资 独角兽 主流媒体 非营利 估值 营利 商业化 商业模式 用户增长 用户反馈 算力 成本 训练成本
    企业版 团队版 合规 私有部署 数据安全 金融 医疗 安全审计 上市 资本 算力芯片 自研芯片 生成式
    供应链 集成 计费 付费 API接口 应用场景 性能评测 测试基准 内容生成 多模态 语音生成 视频生成
    Sora 视频 音频 视频创作 Agent 智能体 工具调用 Codex Atlas 浏览器 实时搜索 联网搜索 文件搜索
    推理模型 深度推理 推理成本 推理 产业链 模型切换 Token tokens GPU 流式 输出长度 模型协议 API协议
    广告 创业 硬件 开发者 域名 论文 算法 工作流 模板 数学题 编程题 数据集 引用 来源 开发工具
    代码助手 产品功能 发布会 数学 科学 数据隐私 版权 合同 代码库 优化效率 落地 效率 工作效率
    文字内容 写论文 问答 聊天工具 导览稿 公众号 考试 创作 AI 风险控制 事实一致性 员工 裁员
    微软 谷歌 国家 地区 浏览 网页 搜索 接口 部署 生态 投资 升级 代码 编码 工具 迭代 训练
    商用 研发 价格 语料 数字化 新模型 算法架构 人工智能 应用领域 内容创作 自然语言 出圈
  `,
  'leaving-megacities': `
    户口 北京户口 落户 积分落户 购房资格 社保 公积金 首付 买房 房价 房租 贷款 房贷 学区房
    合租 租房 租金 学区 上学 读书 教育 小孩 孩子 幼儿园 父母 相亲 结婚 成家 带娃 生育
    返乡 回家乡 回老家 老家 家乡 省会 地铁 公交 高铁 通勤 空气 雾霾 堵车 交通
    交通成本 实习 校招 应届生 毕业生 国企 体制内 公务员 教师 互联网 程序员 测试开发
    大厂 跳槽 裁员 离职 失业 失业金 疫情 自媒体 探店 远程 自由职业 副业 创业 做生意
    开店 电商 服务业 制造业 券商 设计师 高材生 专业对口 人才 引才 产业 园区
    工资 月薪 年薪 薪资 降薪 收入 就业率 工资差距 职位 岗位 招聘
    工作机会 发展空间 人脉 熟人 圈子 拼爹 关系户 资源 人口流入 净流入 人口
    家庭 老人 亲人 朋友 朋友圈 归属感 大学同学 收入上限 生活成本 生活质量 生活节奏
    消费水平 民宿 自建房 房产 郊区 六环 天通苑 CBD 城中村 海外 出国 留学 双城
    贷款买房 车牌 摇号 燕郊 县城 三四线 新一线 小城市 小地方 落脚 一线机会
    花呗 快递 朴朴 加班 双休 抢票 买车 工龄 人才政策 住房 便利店 青年 白领
    压力 竞争 收入差 机会成本 温州 苏州 郑州 成都 杭州 西安 厦门 南京 合肥
    天津 沈阳 青岛 广东 福州 武汉 长沙 东莞 宁波 西北 江苏 重庆 互联网行业 移民
    北京 上海 广州 深圳 本地 行业 回家 消费 开销 上班 小城 亲友 子女 家人 母亲 亲戚 亲友关系
    打拼 养老 学校 房子 房东 职业 同学 同事 城区 本地人 薪水 打工 定居 暴涨 面试 居住
    就业 家庭背景 职业发展 人情世故 省内 购房 租住 关系 月收入 房屋 房租上涨 缺人
  `,
  involution: `
    囚徒困境 纳什均衡 零和博弈 零和游戏 零和 负和 恶性竞争 过度竞争 跟风 出局 退出
    996 955 007 997 躺平 鸡娃 加班 加班费 无效加班 加班文化 末位淘汰 熬夜 降薪 裁员 涨薪
    工人阶级 劳动者 劳动时间 劳动强度 工作时长 工作时间 劳动价值 工资 工时 工酬 薪资
    垄断 劳动异化 资本家 资本论 马克思 剥削 利润 效率 生产力 生产率 生产资料 生产关系
    贫富差距 分配不均 分配制度 分配机制 资源分配 高端产业 工业革命 人口压力 经济增长 存量 过剩
    产能过剩 供大于求 经济发展 发展空间 内部竞争 结构性 边际回报 边际收益 边际 劳动力
    机会成本 价格战 格尔茨 黄宗智 人类学 社会学 文化模式 进化 退化 向内演化
    精耕细作 土地 农业 农民 水稻 耕地 小农 农业生产 劳动投入 通缩 市场饱和 社会进步
    名额 清华 北大 高考 录取 考研 读研 学历 绩点 教育资源 打卡 图书馆 学霸 补习班
    竞争者 晋升 工位 大厂 程序员 狼性文化 公司业绩 劳动法 无偿 计件 报酬 片酬 餐补 打工人
    外卖 骑手 网约车 顺风车 专车 司机 社区小店 平台补贴 洗衣店 回报 岗位 升职
    内耗 有限资源 存量时代 蛋糕 竞价 观影 电影院 看电影 前排 后排 区别
    剑谱 辟邪剑谱 葵花宝典 武功 书店 削铅笔 磨刀石 小镇 鞋店 裁缝店 人工费
    分数 竞争策略 上升通道 走出去 鱿鱼游戏 工业化 资本主义 蛋糕店 价差 创新 创新能力
    技术创新 组织细化 低水平重复 精益求精 马太效应 打井 自来水 商业模式 差异化 反内卷
    停滞 社会发展 教育 职场 劳动 消耗 学生 人口 就业 经济 学术 阶级 资源有限
    组织 文化 农村 工厂 生产 劳动效率 工时压力 固定名额 学校 机会 价格 利益
    技术红利 放羊 跑步 参与者 收益 整体收益 劳务 市场 滞缓 总量 信息不对称
    环境 社会学 同学 流行 水平 收入 成本 平台 努力 行业
  `,
};
const gloss = {
  RLHF:'用人类反馈训练模型', Copilot:'编程辅助工具', Codex:'AI编程工具',
  Agent:'能用工具执行任务的AI', API:'应用程序接口', GPT:'生成式语言模型',
  '996':'早九晚九每周六天', '955':'朝九晚五每周五天', '007':'全天候无休的夸张说法',
  '997':'朝九晚九每周七天', 朴朴:'生鲜即时配送平台', 花呗:'支付宝信用消费',
  囚徒困境:'个人最优引发整体低效', 格尔茨:'美国人类学家',
  黄宗智:'研究中国社会经济的学者', 学区房:'与入学划片相关的房产',
  纳什均衡:'参与者都不愿单方改策略', 土客械斗:'清代广东的地方冲突',
};
const exclude = /^(?:北上广|内卷|ChatGPT|工作|生活|城市|问题|回答|感觉|时间|公司|朋友|个人|发展|资源|作者|文章)$/iu;
const allowed = term => [...term].length >= 2 && [...term].length <= 6 && !exclude.test(term)
  && /^[\p{Script=Han}A-Za-z0-9-]+$/u.test(term);
function matcher(term) {
  const escaped = term.replace(/[.*+?^$${}()|[\]\\]/gu, '\\$&');
  const left = /^[A-Za-z0-9]/u.test(term) ? '(?<![A-Za-z0-9])' : '';
  const right = /[A-Za-z0-9]$/u.test(term) ? '(?![A-Za-z0-9])' : '';
  return new RegExp(left + escaped + right, 'u');
}
function excerptAround(text, term) {
  const position = text.search(matcher(term));
  assert(position >= 0, `Missing ${term} in evidence source`);
  const start = Math.max(0, position - 43);
  const end = Math.min(text.length, position + term.length + 49);
  return (start ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
}
const numberOfEvidence = 2;
const perBucket = 8;
const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });
const [operation, output] = process.argv.slice(2);
const result = { periodTerms:{}, yearTerms:{} };
const stats = [];
for (const [id,timeline] of timelines) {
  const qid = /\/question\/(\d+)/u.exec(timeline.topic.questions[0].url)[1];
  const answers = Object.values(timeline.answers).map(answer => {
    const source = sources.get(`${qid}/${answer.id}`);
    assert(source, `Missing source for ${id}/${answer.id}`);
    return { answer, ...source };
  });
  assert.equal(answers.length, timeline.sample.total);
  const count = { id, full:0, search:0, page:0, hit:0, refs:0 };
  for (const {kind} of answers) count[kind]++;
  const editorial = new Set(lexicons[id].trim().split(/\s+/u));
  const terms = new Set(editorial);
  if (operation === 'inspect') {
    for (const {text} of answers) for (const {segment, isWordLike} of segmenter.segment(text)) {
      if (isWordLike && allowed(segment) && /\p{Script=Han}/u.test(segment)) terms.add(segment);
    }
  }
  const matches = [...terms].filter(allowed).map(term => {
    const test = matcher(term);
    return { term, occurs: answers.filter(row => test.test(row.text)), test };
  }).filter(row => row.occurs.length >= 3);
  for (const [mode, target] of [['period','periodTerms'],['year','yearTerms']]) {
    result[target][id] = {};
    for (const bucket of timeline.buckets[mode].filter(b=>b.n >= 10)) {
      const scored = [];
      for (const {term, occurs, test} of matches) {
        const inside = occurs.filter(({answer})=>answer.year >= bucket.from && answer.year <= bucket.to);
        const outside = occurs.length - inside.length;
        if (inside.length < 3 || outside === 0) continue;
        const lift = (inside.length / bucket.n) / (outside / (answers.length - bucket.n));
        if (lift < 1.25) continue;
        const exact = inside.filter(({answer})=>test.test(answer.quote));
        scored.push({ term, inside, lift, exact, dictionary:editorial.has(term) });
      }
      scored.sort((a,b)=>Number(b.exact.length >= numberOfEvidence)-Number(a.exact.length >= numberOfEvidence)
        || b.lift-a.lift || b.inside.length-a.inside.length || a.term.localeCompare(b.term,'zh'));
      if (operation === 'inspect' || operation === 'lexicon') {
        console.log(`${id} ${mode} ${bucket.key} (${bucket.n})  ` + scored.slice(0,Number(process.env.D4_INSPECT_COUNT ?? 36)).map(x =>
          `${x.dictionary?'':'#'}${x.term}:${x.inside.length}/${x.exact.length}/${x.lift.toFixed(1)}`).join(' '));
        continue;
      }
      const chosen = [];
      for (const row of scored) {
        if (chosen.length >= 6 && row.exact.length < numberOfEvidence) break;
        if (chosen.some(x=>x.term.includes(row.term)||row.term.includes(x.term))) continue;
        chosen.push(row);
        if (chosen.length === perBucket) break;
      }
      assert(chosen.length >= 6, `Too few distinctive terms in ${id}/${bucket.key}: ${chosen.map(x=>x.term).join(' ')}`);
      result[target][id][bucket.key] = chosen.map(({term,inside,lift,exact}) => {
        const evidence = [...exact, ...inside.filter(x=>!exact.includes(x))].slice(0,numberOfEvidence);
        const fromSummary = evidence.filter(row=>!exact.includes(row));
        const quoteHits = evidence.length - fromSummary.length;
        if (gloss[term]) assert([...gloss[term]].length <= 12, `Oversize gloss: ${term}`);
        count.hit += quoteHits;
        count.refs += evidence.length;
        return {
          term, answers:inside.length, lift:Number(lift.toFixed(2)),
          ...(gloss[term] ? {gloss:gloss[term]} : {}),
          evidence:evidence.map(({answer})=>answer.id),
          ...(fromSummary.length ? {
            evidenceNote: quoteHits ? '部分回答使用较长的接口摘要节选。' : '以下回答使用较长的接口摘要节选。',
            evidenceExcerpts: Object.fromEntries(fromSummary.map(({answer, text}) => [answer.id, excerptAround(text, term)])),
          } : {}),
        };
      });
    }
  }
  stats.push(count);
}
if (operation === 'build') writeFileSync(output,JSON.stringify({...data,...result},null,2)+'\n','utf8');
else assert(['inspect','lexicon'].includes(operation));
console.log(JSON.stringify(stats));
