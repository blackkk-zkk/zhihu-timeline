/**
 * 银河里其余 25 个问题的话题定义（Claude 写，2026-12-03）。
 * 每题三类立场（tone 决定蓝 / 橙 / 灰），理由各挂在一类立场下。
 * Codex 按这里的 key 逐条标注 galaxy-samples.json 里的回答（任务 D7），产出 galaxy-topics.json。
 * angle: true 的题，三种颜色只区分答主的切入角度，不表示支持或反对。
 * periods 不写时按样本年份自动切成 3–4 段（见 autoPeriods），少于 10 条的时期会和相邻时期合并。
 *
 * 标注规则（所有题通用，D7 返工时补，2026-12-03）：
 * - 立场看答主的结论：全文最后落在哪一边。只摆事实、没有结论的，按它摆的事实主要支撑哪一边。
 * - 理由选答主花篇幅最多、用来支撑结论的那一条；同时提到几条时不要按出现顺序选。
 * - angle 题（经历类）按「引出这段经历或感受的那件事」归类，不按情绪。
 * - 反讽、反问按字面反过来的意思判断；拿不准就标 low，不要猜。
 * - guide 是这道题的补充规则，优先于通用规则。
 *
 * 审阅时 Claude 加的字段（写在这里，Codex 再覆盖 galaxy-topics.json 也不会丢）：
 * - checked: [认同条数, 抽查条数]：Claude 另抽一组样本核对立场，写进页面的标注说明。
 * - include: [{ id, stance, reason, gist, quote }]：D7 排除了、但按现在的分类表能归类的回答，由 Claude 补标收回；
 *   quote 必须是这条回答接口摘要里的原文（galaxy-samples.json 或 refresh-samples.json），服务端启动时核对
 * - relabel: { 回答 id: { stance, reason, gist? } | { drop: true } }：抽查时发现标错的由 Claude 改标，反话、离题的剔除（对 D7、include、补标都生效）
 * - goldFix: { swap: { 原金句回答 id: 新金句 }, featured: 主金句回答 id }：换掉读不通的半句或换主金句，
 *   新金句同样必须是摘句原文或核对过的候选句。
 */

const S = (key, label, tone) => ({ key, label, tone });
const R = (key, label, stance) => ({ key, label, stance });

export const galaxyTopics = [
  // ── 科技与程序员 ──
  {
    id: 'cs-boom', questionId: '552629698', shortTitle: '计算机炸了', tier: 1,
    title: '都说计算机今年炸了，究竟炸到什么程度呢？',
    guide: '讲自己校招经历的，看他对计算机专业的结论：劝退或说饱和 → saturated；说好学校、强的人照样好找 → depends 的 tier。',
    checked: [11, 12],
    relabel: { '3069065822': { stance: 'saturated', reason: 'crowd', gist: '计算机会像当年的英语一样，从稀缺变成普遍技能' } },
    goldFix: { swap: { '3427831542': { answerId: '3427831542', text: '并不是计算机炸了，而是行业已经脱离了那种粗放式的发展模式。', note: '2024 年 · 行业从粗放转向筛选' } } },
    stances: [S('worth', '仍然值得学', 'pos'), S('saturated', '已经饱和', 'neg'), S('depends', '看学校和个人', 'neutral')],
    reasons: [
      R('demand', '长期需求与基础价值', 'worth'), R('ai', 'AI 带来新岗位', 'worth'),
      R('jobs', '秋招缩招与裁员', 'saturated'), R('crowd', '报考人数与内卷', 'saturated'),
      R('tier', '学校层次与个人能力', 'depends'), R('pivot', '转方向：考研、考公、换行', 'depends'),
    ],
  },
  {
    id: 'coder-35', questionId: '22937279', shortTitle: '程序员 35 岁', tier: 1,
    title: '程序员工作只能做到 35 岁吗？之后的路是怎么走的呢？',
    guide: '被裁后转岗的经历：重点在说明「到了年龄就被淘汰」→ crisis；重点在介绍后来怎么走 → paths。',
    checked: [11, 12],
    goldFix: { swap: { '3443460178': { answerId: '3443460178', text: '假如你在这个年龄前后不小心失业了，再找工作比较困难。', note: '2024 年 · 失业后再就业' }, '2734567108': { answerId: '664389503', text: '35岁，是程序员职业生涯的终局之战。', note: '2019 年 · 年龄线开始被当真' } } },
    stances: [S('keep', '能一直写下去', 'pos'), S('crisis', '35 岁危机是真的', 'neg'), S('paths', '转管理或换赛道', 'neutral')],
    reasons: [
      R('skill', '技术积累与终身学习', 'keep'), R('examples', '身边或国外的老程序员', 'keep'),
      R('hiring', '招聘年龄线与裁员', 'crisis'), R('cost', '体力、家庭与性价比', 'crisis'),
      R('management', '转管理、架构', 'paths'), R('switch', '转行、副业、创业', 'paths'),
    ],
  },
  {
    id: 'coder-hard', questionId: '39813913', shortTitle: '程序员有多累',
    checked: [7, 8],
    title: '程序员到底有多累、多辛苦？',
    guide: '既说累又说钱多的，看结论：「累但值」或「比别的行业强」→ fine；只是顺带提钱 → hard。',
    stances: [S('hard', '很累', 'neg'), S('fine', '没那么累', 'pos'), S('depends', '看行业和公司', 'neutral')],
    reasons: [
      R('overtime', '加班与上线', 'hard'), R('process', '需求变更与沟通', 'hard'), R('mind', '脑力消耗与焦虑', 'hard'),
      R('pay', '回报和别的行业比', 'fine'), R('sector', '行业、公司之间差别大', 'depends'),
    ],
  },
  {
    id: 'coder-older', questionId: '41328565', shortTitle: '老程序员去哪了',
    checked: [8, 8],
    // 主金句去掉句首「所以，」；三条注释补上年份
    goldFix: { swap: { '91955068': { answerId: '91955068', text: '不是年纪大了都转行，而是水平差的都淘汰了。', note: '2016 年 · 技术能力' }, '3504181592': { answerId: '3504181592', text: '没有，还在继续写代码，只不过做一些和金融相关的慢行业。', note: '2024 年 · 转向金融行业继续开发' }, '1750050146': { answerId: '1750050146', text: '一般来说大厂 M3这类的管理者，就不用担心35退休的问题了，最起码也能干到40+。', note: '2021 年 · 从技术岗走向管理' }, '1956704587097568259': { answerId: '1956704587097568259', text: '当过瑜伽老师，现在又重返职场，不过从软件转行到硬件。', note: '2025 年 · 往返于行业之间' } } },
    title: '上了年纪的大多数程序员都转行了吗？',
    stances: [S('still', '还在做技术', 'pos'), S('out', '被迫离开或转行', 'neg'), S('moved', '转管理、自立门户或退休', 'neutral')],
    reasons: [
      R('expertise', '技术深度与经验稀缺', 'still'), R('young-industry', '行业年轻，老程序员本来就少', 'still'),
      R('layoff', '裁员与招聘门槛', 'out'), R('burnout', '加班与身体', 'out'),
      R('management', '转管理', 'moved'), R('adjacent', '转到相近领域', 'moved'), R('self', '自雇、创业或主动退休', 'moved'),
    ],
  },
  {
    id: 'manong', questionId: '20448124', shortTitle: '「码农」',
    checked: [7, 8],
    title: '为什么中国的程序员总被称为「码农」？',
    guide: '「搬砖」类说法：语气轻松、自己这么叫 → embrace；在抱怨重复劳动或地位低 → belittled。',
    stances: [S('embrace', '坦然自称', 'pos'), S('belittled', '被看低', 'neg'), S('distinction', '码农和工程师之分', 'neutral')],
    reasons: [
      R('humor', '自嘲与圈内玩笑', 'embrace'),
      R('status', '社会地位与待遇', 'belittled'), R('repetitive', '重复劳动', 'belittled'),
      R('skill-tier', '技术层次之分', 'distinction'), R('wording', '词源与中外对比', 'distinction'),
    ],
  },
  {
    id: 'coder-youth', questionId: '20267751', shortTitle: '吃青春饭吗',
    checked: [8, 8],
    title: '国内的程序员（软件工程师）这一职业，是吃青春饭的吗？',
    stances: [S('no', '不是青春饭', 'pos'), S('yes', '是青春饭', 'neg'), S('depends', '看个人怎么走', 'neutral')],
    reasons: [
      R('experience', '经验越老越值钱', 'no'), R('data', '年龄结构数据', 'no'),
      R('age-limit', '招聘年龄与淘汰', 'yes'), R('churn', '技术更新太快', 'yes'),
      R('paths', '转管理或转行', 'depends'),
    ],
  },
  // ── 教育与读书 ──
  {
    id: 'learn-cs', questionId: '266720591', shortTitle: '自学从哪开始', angle: true,
    checked: [8, 8],
    // 原主金句「我建议，前提：学个Java语言」是半句；换成赞同最高的完整句
    goldFix: { swap: { '2539250289': { answerId: '2830848571', text: '自学计算机专业，我个人觉得Java是比较好学的，因为本人就是自学Java转行。', note: '2023 年 · 自学转行选 Java' }, '2147626065': { answerId: '2109654426', text: 'C语言学完之后需要把计算机基础补上，只有把基础打扎实，后面学任何一门语言都会更加的轻松。', note: '2021 年 · 先补基础再学语言' } }, featured: '2109654426' },
    title: '自学计算机该先从什么开始？入门推荐学什么语言？',
    guide: '同时谈目标和推荐语言的，看第一步建议做什么：先选一门语言动手 → easy；先学 C 或基础课 → basics；先想清楚为什么学 → goal。',
    stances: [S('easy', '先上手', 'pos'), S('goal', '先想清楚目标', 'neg'), S('basics', '先打基础', 'neutral')],
    reasons: [
      R('python', 'Python 等易上手语言', 'easy'), R('job-lang', '就业常用语言（Java / JS）', 'easy'),
      R('why', '为什么学、学来做什么', 'goal'),
      R('c-lang', 'C 语言', 'basics'), R('cs-courses', '计算机基础课', 'basics'),
    ],
  },
  {
    id: 'cs-college', questionId: '27368268', shortTitle: '大学四年学什么', angle: true,
    checked: [8, 8],
    goldFix: { featured: '2077128251269563822' },
    title: '计算机专业大学生应该在大学四年踏实学哪些东西？',
    guide: '给整套学习计划的，看答主强调「最重要」的那部分；没有强调就看篇幅最大的部分。',
    stances: [S('practice', '做项目、找实习', 'pos'), S('interview', '刷题和面试', 'neg'), S('foundations', '打牢基础课', 'neutral')],
    reasons: [
      R('projects', '项目与开源', 'practice'), R('internship', '实习', 'practice'), R('ai', 'AI 方向', 'practice'),
      R('leetcode', '算法题与竞赛', 'interview'),
      R('cs-core', '操作系统、网络等核心课', 'foundations'), R('math-english', '数学与英语', 'foundations'),
    ],
  },
  {
    id: 'repeat-exam', questionId: '29815293', shortTitle: '复读生公平吗',
    checked: [8, 8],
    // D8 补标抽查后改标或剔除（反话、离题、小说片段）
    relabel: {
      '727997574': { stance: 'fair', reason: 'equal', gist: '限复读就得连补习一起限，逻辑不通' },
      '1928144883': { stance: 'nuanced', reason: 'policy', gist: '根子在名额少、分配不均，不在复读' },
      '1939814219': { stance: 'fair', reason: 'equal', gist: '地区差异才不公平，复读不算' },
      '2903549740': { stance: 'fair', reason: 'second-chance', gist: '复读是发挥失常者的无奈选择' },
      '3510758206': { stance: 'nuanced', reason: 'policy', gist: '复读一年可以，多年复读应受限' },
    },
    // 「这是针对公办高中的一项政策」离开上下文读不懂
    goldFix: { swap: { '69611518141': { answerId: '1132163972', text: '所有考生都有资格复读，这就是公平。', note: '2020 年 · 人人都能复读' } }, featured: '3438902056' },
    title: '复读生是否对应届生不公平，是否该对复读生采取限制措施？',
    guide: '反对一刀切、但支持部分限制（如公办学校不招复读、限制专项计划）→ nuanced。',
    stances: [S('fair', '不该限制', 'pos'), S('unfair', '应该限制', 'neg'), S('nuanced', '看具体政策', 'neutral')],
    reasons: [
      R('second-chance', '给失利者机会', 'fair'), R('equal', '考场面前人人平等', 'fair'),
      R('resources', '挤占名额与资源', 'unfair'), R('stats', '复读比例上升', 'unfair'),
      R('policy', '招生政策与学校规定', 'nuanced'),
    ],
  },
  {
    id: 'phd-hard', questionId: '31645327', shortTitle: '读博有多苦',
    checked: [8, 8],
    title: '读博士有多苦？',
    guide: '经历里导师、论文、心理压力同时出现时，理由选答主认为「最苦」的那个；把苦归因于导师或课题组 → depends。',
    stances: [S('hard', '很苦', 'neg'), S('worth', '苦但值得', 'pos'), S('depends', '看导师和方向', 'neutral')],
    reasons: [
      R('papers', '论文与毕业压力', 'hard'), R('money', '经济与年龄', 'hard'), R('mental', '心理健康', 'hard'),
      R('growth', '成长与学术自由', 'worth'),
      R('advisor', '导师与课题组', 'depends'),
    ],
  },
  // ── 城市与房子 ──
  {
    id: 'housing-price', questionId: '20887105', shortTitle: '房价为什么高', tier: 1, angle: true,
    title: '中国的房价为什么这么高？',
    guide: '同时讲土地、信贷、人口的，看答主认为的「根本原因」；没有明说就看篇幅最大的部分。',
    checked: [11, 12],
    stances: [S('market', '供需与城市化', 'pos'), S('policy', '土地财政与制度', 'neg'), S('cycle', '货币与周期', 'neutral')],
    reasons: [
      R('urban', '城市化与人口流入', 'market'), R('resources', '教育医疗等资源集中', 'market'),
      R('land', '土地财政', 'policy'), R('tax', '税费与制度设计', 'policy'),
      R('credit', '货币与贷款杠杆', 'cycle'), R('downturn', '回落与去库存', 'cycle'),
    ],
  },
  {
    id: 'buy-now', questionId: '650822684', shortTitle: '现在该买房吗', tier: 2,
    title: '房价一直在降，现在该不该买房？',
    guide: '「能负担、刚需就买，否则别买」这类条件性意见 → needs 的 afford。',
    checked: [12, 12],
    // 原 2026 年那句「但实际上…」离开上下文读不懂；主金句换成占多数的「再等等」里赞同最高的一句
    goldFix: {
      swap: { '2054630097118933003': { answerId: '3528725365', text: '一想到买房会清空我的存款，背负贷款，我就觉得这个事情可以缓缓', note: '2024 年 · 不想清空存款背上贷款' } },
      featured: '3528725365',
    },
    stances: [S('buy', '可以买', 'pos'), S('wait', '再等等', 'neg'), S('needs', '看需求和负担能力', 'neutral')],
    reasons: [
      R('easing', '降息降首付等政策', 'buy'), R('bargain', '价格已经到位', 'buy'),
      R('falling', '还会继续跌', 'wait'), R('debt', '负债与收入风险', 'wait'),
      R('own-use', '刚需自住', 'needs'), R('afford', '量力而行', 'needs'), R('location', '看城市和地段', 'needs'),
    ],
  },
  {
    id: 'big-city', questionId: '22614212', shortTitle: '去一线打拼',
    checked: [7, 8],
    title: '为什么很多年轻人都愿意到京沪穗深打拼？',
    guide: '看答主直接说出的去大城市的动机；只讲大城市生活多辛苦、没说动机的 → cost。',
    stances: [S('chance', '机会多', 'pos'), S('cost', '代价大', 'neg'), S('away', '为了离开和见识', 'neutral')],
    reasons: [
      R('fair-chance', '相对公平的机会', 'chance'), R('income', '收入与行业', 'chance'),
      R('housing', '房价与生活成本', 'cost'), R('lonely', '漂泊与孤独', 'cost'),
      R('freedom', '摆脱熟人社会', 'away'), R('dream', '梦想与见识', 'away'),
    ],
  },
  // ── 工作与阶层 ──
  {
    id: 'nine-nine-six', questionId: '50587609', shortTitle: '996',
    checked: [8, 8],
    // D8 补标抽查后改标或剔除（反话、离题、小说片段）
    relabel: {
      '1838531873': { stance: 'exploit', reason: 'labor-law', gist: '奋斗不等于强制加班' },
    },
    // 去掉句首的「而」；原主金句以「所以」开头、又不在摘句里，换成「竞争所迫」一方的完整句，主金句改用同为 181 赞的「盛行与否」
    goldFix: { swap: { '650135239': { answerId: '650135239', text: '“盛行”与否，在于管不管。', note: '2019 年 · 规则是否执行' }, '650576773': { answerId: '625808618', text: '绝大多数提出996工作制的企业都是互联网企业，其业务的壮大和追赶性质的圈地发展模式需要大量的智慧劳动力的不间断付出。', note: '2019 年 · 互联网扩张需要人手' } }, featured: '650135239' },
    title: '国内为什么开始盛行 996 工作制？',
    guide: '反对 996 时：归因于老板、资本或违法 → exploit；归因于行业竞争、经济形势 → pressure。',
    stances: [S('exploit', '是压榨', 'neg'), S('pressure', '竞争所迫', 'neutral'), S('defend', '年轻该拼', 'pos')],
    reasons: [
      R('labor-law', '劳动法与权益', 'exploit'), R('capital', '资本与剩余价值', 'exploit'),
      R('competition', '行业竞争与人口红利', 'pressure'),
      R('growth', '成长与回报', 'defend'),
    ],
  },
  {
    id: 'in-system', questionId: '21104354', shortTitle: '体制内还是体制外', angle: true,
    checked: [8, 8],
    title: '体制内 3000，体制外 15000，你怎么选？',
    guide: '看答主最后选哪边；只做比较、不给选择的 → depends。',
    stances: [S('inside', '选体制内', 'pos'), S('outside', '选体制外', 'neg'), S('depends', '看人看阶段', 'neutral')],
    reasons: [
      R('stability', '稳定与保障', 'inside'), R('hidden', '隐性福利与社会评价', 'inside'),
      R('income', '收入差距', 'outside'), R('growth', '能力与成长', 'outside'),
      R('life-stage', '年龄、家庭与城市', 'depends'),
    ],
  },
  {
    id: 'bottom', questionId: '39997502', shortTitle: '辛劳一生仍在底层', angle: true,
    checked: [8, 8],
    relabel: { '287860140': { stance: 'agency', reason: 'cognition', gist: '投错平台、背上房贷的人在洗牌中出局' } },
    // 去掉句首的「所以，」
    goldFix: { swap: { '183258756': { answerId: '183258756', text: '绝大多数人的辛劳只是重复', note: '2017 年 · 单一技能的限制' } } },
    title: '为什么很多人辛劳一生，仍然生活在社会底层？',
    guide: '看答主把主要原因放在哪：个人的认知、选择、方法 → agency；出身、阶层、分配规则 → structure；运气、时代机遇 → fate。因果链按链条的起点算。',
    stances: [S('agency', '方法与认知', 'pos'), S('structure', '结构与出身', 'neg'), S('fate', '运气与时代', 'neutral')],
    reasons: [
      R('cognition', '认知与选择', 'agency'), R('leverage', '技能与杠杆', 'agency'),
      R('class', '阶层与出身', 'structure'), R('rules', '分配与规则', 'structure'),
      R('luck', '运气与时代机遇', 'fate'),
    ],
  },
  {
    id: 'low-income', questionId: '24114362', shortTitle: '年收入一万', angle: true,
    checked: [7, 8],
    title: '年收入一万元上下的人都是怎么过日子的？',
    guide: '日常描述里困难和省钱都有时，看答主的落点：「也能过下去」→ getting-by；「很难、付出代价」→ hardship。',
    stances: [S('getting-by', '省着也能过', 'pos'), S('hardship', '艰难与代价', 'neg'), S('observe', '旁观与比较', 'neutral')],
    reasons: [
      R('frugal', '精打细算', 'getting-by'), R('family', '家人互助', 'getting-by'),
      R('illness', '病与意外', 'hardship'), R('debt', '欠债与压力', 'hardship'),
      R('compare', '地区与时代对比', 'observe'),
    ],
  },
  {
    id: 'poor-family', questionId: '309174181', shortTitle: '家里很穷', angle: true,
    checked: [8, 8],
    // 主金句「它的种子…」没有上下文读不懂，换成说贫穷留下习惯的一句
    goldFix: { featured: '1954586364612949490' },
    title: '家里很穷是一种怎样的体验？',
    guide: '看回答的落点：回忆里的温情 → warmth；至今的伤痕和自卑 → scars；后来怎么走出来 → climb。',
    stances: [S('warmth', '苦中的温暖', 'pos'), S('scars', '留下的伤痕', 'neg'), S('climb', '走出来的路', 'neutral')],
    reasons: [
      R('love', '家人的爱', 'warmth'),
      R('shame', '自卑与羞耻', 'scars'), R('scarcity', '缺钱的日常', 'scars'),
      R('study', '读书改变', 'climb'), R('work', '打工与自立', 'climb'),
    ],
  },
  {
    id: 'million-income', questionId: '21809313', shortTitle: '年入百万',
    checked: [8, 8],
    // 「但这部分人…」离开上下文读不懂
    goldFix: { swap: { '145781481': { answerId: '62272607', text: '朋友们，题主说的是稳定年入百万啊！', note: '2015 年 · 强调「稳定」' } } },
    title: '年收入 100 万在目前中国属于什么水平？',
    guide: '先分清答主说的是工资、家庭收入还是营业额，再看他的结论：很高 → high；不算有钱 → not-rich；要看城市或来源 → context。',
    stances: [S('high', '已经很高', 'pos'), S('not-rich', '不算有钱', 'neg'), S('context', '看城市和来源', 'neutral')],
    reasons: [
      R('stats', '收入分位数据', 'high'),
      R('living-cost', '房价与生活成本', 'not-rich'), R('fragile', '税负与职业不稳', 'not-rich'),
      R('city', '城市差异', 'context'), R('source', '打工还是经营', 'context'),
    ],
  },
  // ── 婚恋与家庭 ──
  {
    id: 'no-marriage', questionId: '318826444', shortTitle: '不想结婚', tier: 2, angle: true,
    title: '为什么现在越来越多的年轻人不想结婚？',
    guide: '看答主给的主要原因：不需要、单身更好 → choice；钱不够 → cost；怕离婚、怕育儿、怕原生家庭 → risk。想结但找不到合适的人、宁缺毋滥 → risk 的 divorce。',
    checked: [11, 12],
    stances: [S('choice', '不需要', 'pos'), S('cost', '结不起', 'neg'), S('risk', '不敢', 'neutral')],
    reasons: [
      R('single', '一个人也过得好', 'choice'), R('freedom', '自由与自我', 'choice'),
      R('betrothal', '彩礼房车', 'cost'), R('income', '收入与工作', 'cost'),
      R('divorce', '怕遇人不淑、离婚代价高', 'risk'), R('family-burden', '原生家庭与育儿负担', 'risk'),
    ],
    // D7 排除的「择偶不匹配」和当时没有摘要的回答，按现在的分类表收回（Claude 12-04 补标）
    include: [
      { id: '3400047791', stance: 'risk', reason: 'divorce', gist: '男女都在找结婚对象，却始终互不匹配', quote: '一群女的在找结婚对象，一群男的在找结婚对象 然后双方各找各的，互不干扰' },
      { id: '3467017385', stance: 'risk', reason: 'divorce', gist: '择偶条件层层叠加，几乎没人能满足', quote: 'xhs看到的，不是我就想问问有几个能满足这要求啊？' },
      { id: '27259743323', stance: 'risk', reason: 'divorce', gist: '身边人多是没找到合适的，并非不想结', quote: '问就是没找到合适的，觉得暂时不结婚是最优解，但没想着一直不结婚，还是想结婚生孩子的。' },
      { id: '1951940039861831155', stance: 'risk', reason: 'divorce', gist: '想结的找不到，或自己条件配不上对方', quote: '大概就是，找不到自己想结的，或者找到了但是自己段位没跟上人家不给自己匹。' },
      { id: '1970232526510457858', stance: 'risk', reason: 'divorce', gist: '男女双方真实的择偶需求并不一致', quote: '想知道他们的真实择偶需求，去短剧区看看爆火剧的共同特征，就明白了。' },
      { id: '2108933946365035942', stance: 'cost', reason: 'income', gist: '贫富差距拉大，抬高了婚育门槛', quote: '贫富差距越来越大，抬高了婚育的准入门槛。' },
      { id: '2091653392443744971', stance: 'cost', reason: 'betrothal', gist: '房价压在 90 后身上，结婚生子负担重', quote: '房地产割了90后 还生孩子结婚多不开。' },
      { id: '2107862763729052689', stance: 'choice', reason: 'single', gist: '只是喜欢一个人住', quote: '什么这的那的 只是喜欢独居而已' },
    ],
  },
  {
    id: 'betrothal', questionId: '53584697', shortTitle: '100 万彩礼', tier: 1,
    title: '该不该问男方要 100 万彩礼？',
    checked: [12, 12],
    // D8 补标抽查后改标或剔除（反话、离题、小说片段）
    relabel: {
      '148455821': { stance: 'no', reason: 'test', gist: '反话列举高彩礼的好处，实为劝阻' },
      '460313680': { stance: 'no', reason: 'burden', gist: '100 万是普通人多年积蓄，不现实' },
      '738456125': { stance: 'no', reason: 'test', gist: '反问女方要百万嫁妆，讽刺所谓考验' },
      '743864496': { stance: 'no', reason: 'test', gist: '反话说要多要点，讽刺借彩礼考验人' },
      '1518282689': { stance: 'no', reason: 'selling', gist: '反话鼓励坚持高价，讽刺借彩礼抬价' },
      '1559550795': { drop: true },
      '2493339209': { stance: 'no', reason: 'test', gist: '真不图钱的父母不会要高彩礼' },
      '2633771716': { stance: 'no', reason: 'selling', gist: '反话称一千万才够，讽刺天价彩礼' },
      '2725230759': { stance: 'depends', reason: 'dowry', gist: '彩礼嫁妆对等给小家，多少都行' },
      '2836817928': { stance: 'depends', reason: 'means', gist: '彩礼要看男方实际能力' },
      '2874280676': { stance: 'depends', reason: 'dowry', gist: '要彩礼可以，嫁妆得对等给' },
      '3276060605': { stance: 'no', reason: 'selling', gist: '反话主张越多越好，讽刺把婚姻当交易' },
      '3429353829': { drop: true },
      '1901807085395637396': { drop: true },
      '2035989496357992171': { stance: 'no', reason: 'selling', gist: '反话建议要一千万，讽刺以彩礼抬身价' },
    },
    stances: [S('yes', '可以要', 'pos'), S('no', '不该要', 'neg'), S('depends', '看双方家境', 'neutral')],
    reasons: [
      R('security', '保障与诚意', 'yes'), R('custom', '习俗与补偿', 'yes'),
      R('selling', '像买卖婚姻', 'no'), R('burden', '掏空家庭、可能违法', 'no'), R('test', '不该用钱考验真心', 'no'),
      R('means', '双方经济条件', 'depends'), R('dowry', '陪嫁与带回', 'depends'),
    ],
  },
  {
    id: 'leftover-women', questionId: '20799658', shortTitle: '「剩女」',
    checked: [8, 8],
    // D8 补标抽查后改标或剔除（反话、离题、小说片段）
    relabel: {
      '122446289': { drop: true },
      '708037226': { drop: true },
      '2180024337': { stance: 'social', reason: 'data' },
      '2244217916': { drop: true },
      '2678352086': { stance: 'mismatch', reason: 'hypergamy' },
      '2678530867': { stance: 'mismatch', reason: 'hypergamy' },
      '48917873739': { stance: 'choice', reason: 'standards' },
    },
    // 「横轴是…」是图表说明
    goldFix: { swap: { '387238524': { answerId: '16228327', text: '因为优秀的女性想找优秀的男性，而优秀的男性只想找年轻漂亮的女性。', note: '2013 年 · 择偶梯度' } } },
    title: '为什么有「剩女问题」？为什么许多优秀的中国女性，还找不到对象？',
    guide: '摘要被截断、看不到结论的标 low；择偶预期与社会压力同时出现时，看答主把「剩」主要归因于哪一边。',
    stances: [S('choice', '自主选择', 'pos'), S('mismatch', '择偶错配', 'neg'), S('social', '社会与家庭压力', 'neutral')],
    reasons: [
      R('independence', '经济独立', 'choice'), R('standards', '不将就', 'choice'),
      R('hypergamy', '向上婚配', 'mismatch'), R('age', '年龄偏好', 'mismatch'),
      R('pressure', '催婚与舆论', 'social'), R('data', '统计数据', 'social'),
    ],
  },
  // ── 时代与记忆 ──
  {
    id: 'china-rising', questionId: '28247984', shortTitle: '中国强大了', angle: true,
    checked: [8, 8],
    // 「全程都是列车工作人员主动」是半句；主金句换成不带装饰符号的完整句
    goldFix: { swap: { '2442282301': { answerId: '2625285747', text: '一位西欧友人一脸鄙夷的打开电脑，让我看看中国的GDP，工业生产总值，铁路里程等等与世界各国的数据，说这还算是发展国家。', note: '2022 年 · 外国友人拿数据反驳「中国穷」' } }, featured: '3244531311' },
    title: '你是什么时候感觉到「中国强大了」？',
    guide: '按引出「强大」感受的那件事归类：在国外或拿外国对比 → abroad；工业、科技、军事 → tech；国内日常生活、救灾 → daily。',
    stances: [S('tech', '工业与科技', 'pos'), S('abroad', '海外经历与对比', 'neg'), S('daily', '日常生活变化', 'neutral')],
    reasons: [
      R('industry', '制造业与基建', 'tech'), R('defense', '军事与航天', 'tech'),
      R('evacuation', '撤侨与海外遭遇', 'abroad'), R('compare', '与外国对比', 'abroad'),
      R('living', '生活水平', 'daily'), R('relief', '救灾与公共服务', 'daily'),
    ],
  },
];

/** 样本跨度 ≤ 5 年按年；否则切成 3–4 段，最后一段到 to 为止 */
export function autoPeriods(from, to) {
  const span = to - from + 1;
  if (span <= 5) return Array.from({ length: span }, (_, i) => [from + i, from + i]);
  const parts = span >= 12 ? 4 : 3;
  const size = Math.ceil(span / parts);
  const out = [];
  for (let start = from; start <= to; start += size) out.push([start, Math.min(start + size - 1, to)]);
  // 末段只剩一年时并进前一段
  if (out.length > 1 && out.at(-1)[0] === out.at(-1)[1]) out.splice(-2, 2, [out.at(-2)[0], to]);
  return out;
}

/**
 * 按时期对比用的最终时期：按 periods 从前往后累加，凑够 min 条才成一段；
 * 末尾不够的并进上一段。timeline.mjs 和 Codex 的时期词汇（periodTerms 的 key）都用它，保证一致。
 * years：本题最终收录的每条回答的年份（排除的不算）
 */
export function mergedPeriods(years, periods, min = 10) {
  if (!periods.length) return [];
  const count = (from, to) => years.filter((y) => y >= from && y <= to).length;
  const out = [];
  let start = periods[0][0];
  for (const [, end] of periods) {
    if (count(start, end) >= min) {
      out.push([start, end]);
      start = end + 1;
    }
  }
  const last = periods.at(-1)[1];
  if (start <= last) {
    const previous = out.pop();
    out.push([previous?.[0] ?? start, last]);
  }
  return out;
}

/** 时期的 key，和 timeline.mjs 的 bucket key 一致：单年 "2024"，多年 "2022-2023" */
export const periodKey = ([from, to]) => (from === to ? String(from) : `${from}-${to}`);

export const ANGLE_NOTE ='颜色区分答主的切入角度，不表示支持或反对。';
