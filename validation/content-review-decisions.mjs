// One reviewed decision per answer, sorted by year and numeric answer ID within each topic.
// Uppercase denotes medium confidence, ! denotes high, and lowercase denotes low.
export const decisions = {
  "chatgpt": [
    "B D A! A A B B! D C! B\nA B C b E D B B C! B\nB! C D B! A B C! C B B\nC B C A! C C A D A C\nB a A E B A C A A! E\nC B B a A D C b B B\nE C B E B A B B E D\nE A A A B B",
    "e D B A! C a B E c A\nA d B C D E E E! E E\nb D B B D B D d D D\nC E E D E B B C! B D\nB B B C B D D E E D\ne D E B E e B B D! D\nE B D E D C B E D D\nE B C C E B"
  ],
  "leaving-megacities": [
    "A K K g l G g A O M\nJ A M L A L A M L A\nG l B B A K C A k K\nA G K C G K M L g L\nA L A O L C l C m A\nm M A k m H C G L A\nB N K l l A",
    "N C L A! B A G! K C M\nA A k o J B B K A G\nH A A A C B K C M A\nJ! B A B A O k A a G\nK C l A A A C K a A\nL A K a A L G C H J\nk O G F H A",
    "C A B A A A A B A L\nA B K A A a C O G M\nk A l L G D A A A D\nl l L O l G k C C F\nO C O G L M L l J K\nO i a G m O G L k G\nA M A A D"
  ],
  "involution": [
    "C D C B! B D C D B D\nC A A B D D A C C B\nC C C! d A B B D B A\nA D D D A C A A! A D\nD A D C C D D C D C\nA C A! A A C A A C D\nD A a A D",
    "D A B C A C D C C B\nD A B A C C A A D A\nb B A C b D D D a C\nB A A C A B B C C D\nA d D A D D D A d D\nD C A D A A A B B b\nC B C D A",
    "D A D A A C C C C D\nb B A B a C A D C D\nD D D B C C C A C A\nC C D A B B C C C C\nB A B B A D D C A A\nC a C C D B B D B B\nc C C",
    "C D A c C D d C A D\nD B A C C C c b C D\nA C A B d A D D B A\nA B c d B B c C C A\nA A B D C B D A A D\nB B C C C A C A C A"
  ]
};

// Independent second-pass stance selections, in the fixed audit order.
export const audit = {
  "chatgpt": [
    "capability",
    "reliability",
    "capability",
    "reliability",
    "capability",
    "capability",
    "conditions",
    "capability",
    "conditions",
    "capability",
    "conditions",
    "conditions",
    "capability",
    "reliability",
    "capability",
    "capability",
    "conditions",
    "capability",
    "conditions",
    "capability",
    "conditions",
    "conditions",
    "conditions",
    "capability",
    "reliability",
    "conditions",
    "capability",
    "conditions",
    "capability",
    "conditions",
    "capability",
    "conditions",
    "reliability",
    "conditions",
    "reliability",
    "capability",
    "capability",
    "capability",
    "capability",
    "capability"
  ],
  "leaving-megacities": [
    "tradeoff",
    "tradeoff",
    "tradeoff",
    "leave",
    "tradeoff",
    "stay",
    "stay",
    "leave",
    "tradeoff",
    "leave",
    "leave",
    "tradeoff",
    "leave",
    "tradeoff",
    "leave",
    "tradeoff",
    "tradeoff",
    "tradeoff",
    "leave",
    "tradeoff",
    "leave",
    "tradeoff",
    "leave",
    "leave",
    "tradeoff",
    "tradeoff",
    "tradeoff",
    "tradeoff",
    "tradeoff",
    "stay",
    "leave",
    "tradeoff",
    "leave",
    "leave",
    "leave",
    "leave",
    "tradeoff",
    "leave",
    "leave",
    "tradeoff"
  ],
  "involution": [
    "structure",
    "structure",
    "structure",
    "structure",
    "labor",
    "structure",
    "competition",
    "competition",
    "competition",
    "structure",
    "competition",
    "competition",
    "competition",
    "labor",
    "structure",
    "structure",
    "competition",
    "competition",
    "competition",
    "competition",
    "competition",
    "structure",
    "structure",
    "structure",
    "labor",
    "structure",
    "competition",
    "competition",
    "competition",
    "labor",
    "structure",
    "competition",
    "competition",
    "competition",
    "structure",
    "structure",
    "labor",
    "structure",
    "structure",
    "labor"
  ]
};

// Short excerpts proposed for the explicitly requested years, checked against local captures.
export const additionalGold = {
  "144131640": [
    "本科毕业那会，有扛不住压力离开的，也有留下的，机会确实有"
  ],
  "153871724": [
    "L就这样留下来了，每天和20多岁的设计师一样出去跑见客户，回来还要自己画图！"
  ],
  "573991110": [
    "已挣够了二线两室一厅的全款，可以回家买房了"
  ],
  "610063033": [
    "每月的花呗还款不会超过三百，前几年怎么也得超过一千。"
  ],
  "958398784": [
    "而且今年春节期间，它说它不打烊，它保证半个小时内送货上门"
  ],
  "1137098202": [
    "如果回二线城市工资4-6千，回三线城市2-4千。"
  ],
  "2842332668": [
    "ChatGPT 对于复杂的对话内容可能会出现重复性内容和模糊不清的回复。"
  ],
  "2886869100": [
    "后排的人为了不被挡着也站了起来",
    "大家看电影的观感并没有提升，反倒是在体力消耗上增加了。"
  ],
  "3203678053": [
    "迫于生计的劳动者不得不以主动增加工作时长（义务加班）"
  ],
  "3219923612": [
    "直到去年11月，对OpenAI的了解还局限在关注科技和软件开发的人群。"
  ],
  "3335992984": [
    "我并不对这个尚未完全成熟的弱人工智能抱有警惕和畏惧性"
  ],
  "3361337193": [
    "当下小城市根本就没办法提供足够的就业"
  ],
  "3417180109": [
    "这两天，和老婆商量后，我们准备再在北京待一年，明年就彻底回老家了。"
  ],
  "3497772489": [
    "这种社区小店都是做街坊生意的，辐射周边一到两公里的小区居民"
  ],
  "3590855822": [
    "一部分人拿走过多的劳动产出就意味着另一部分只能分配到更少的劳动成果。"
  ],
  "4118310696": [
    "所有大模型并不可靠，包括最强、最新的OpenAI o1大模型。"
  ],
  "48306666917": [
    "本来刚要睡，这下瞬间清醒了，OpenAI你这么整我可睡不着了。"
  ],
  "62809910558": [
    "为了确保信息的准确性，他开启了搜索功能。"
  ],
  "122639092068": [
    "更狠的是，它能像记者一样标注来源"
  ],
  "129338214189": [
    "毫无AI味道。\n超真实的AI语音。"
  ],
  "1960313270553515073": [
    "生态集成企业涵盖Figma、HubSpot、Salesforce等应用层公司。"
  ],
  "1910337080418112164": [
    "没想到离职回到老家的她现在干起了自媒体-探店。",
    "在老家安顿生活，每月还能申领一线城市的失业金。"
  ],
  "121339274052": [
    "一个生产蛋糕的工人，每天工作8小时，每小时生产10个蛋糕，合计每个工作日生产80个蛋糕，获得日薪160元。"
  ],
  "1928767812576448586": [
    "工作时间越长，工资越低。"
  ]
};
