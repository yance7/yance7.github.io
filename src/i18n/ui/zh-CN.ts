import type { UiMessages } from '../types.ts'

export const zhCNMessages = {
  navigation: { main: '主导航', mobile: '移动端导航', home: '首页', openMenu: '打开导航', closeMenu: '关闭导航' },
  theme: { light: '亮色', dark: '暗色', switchToLight: '切换到亮色主题', switchToDark: '切换到暗色主题' },
  locale: { selector: '语言选择', zhCN: '简', zhHK: '繁', en: 'EN', switchToZhCN: '当前语言：简体中文', switchToZhHK: '切换至繁體中文', switchToEnglish: 'Switch to English' },
  accessibility: { skipToMain: '跳到主要内容', readingProgress: '阅读进度', home: '返回首页', footerHome: '返回个人档案首页', liveProduct: '打开产品网站', projectStory: '项目故事' },
  common: { online: '在线', current: '当前', previous: '上一张', next: '下一张', readPaper: '阅读论文', openProject: '打开项目', proof: '证据', source: '源码', deployedAs: '上线为', liveProduct: '在线产品', project: '项目', projectNote: '项目说明', chapters: '章节', proofLinks: '证据 / 链接', role: '角色', stack: '技术栈', copyCitation: '复制引用', viewCitationText: '查看引用文本', copyInProgress: '复制中…', copied: '已复制', copyFailed: '复制失败，请手动复制' },
  actions: { scrollToExplore: '滚动探索', readResearch: '阅读研究', viewCaseStudy: '查看产品案例', exploreAcademics: '探索学业', viewHonors: '查看荣誉', enterProject: '进入项目', viewOnGitHub: '在 GitHub 查看', sourceCode: '源码', openResearch: '打开研究' },
  home: { identity: '研究者 / 构建者 / 音乐听众', researchLabel: '研究', selectedWorkLabel: '精选作品', productLabel: '产品', researchToProduct: '研究 → 产品', exploreLabel: '探索', worldsDescription: '把探索、荣誉、研究、作品与音乐分别收进五间屋子。', beyondLabel: '实验室之外', leadership: '领导力', selectedActivities: '精选活动' },
  research: { expandMethodology: '展开方法论', collapseMethodology: '收起方法论', question: '问题', hypothesis: '假设', method: '方法', prototype: '原型', result: '结果', next: '下一步', workbench: '研究工作台', toolsInRotation: '轮换中的工具', researchLoopActive: '研究循环进行中', questionToEvidenceToProduct: '问题 → 证据 → 产品', toolsCount: '工具', methodsLabel: '方法与技术栈' },
  honors: { filterLabel: '荣誉按赛事范围筛选', all: '全部', international: '国际', national: '全国', regional: '省市级', pending: '待核验', sourceLabel: '来源', honorsUnit: '项荣誉' },
  lightbox: { gallery: '演唱会海报大图', close: '关闭灯箱', previous: '上一张', next: '下一张', position: (current, total) => `，第 ${current} 张，共 ${total} 张`, loading: '正在加载图片', failed: '图片加载失败', retry: '重试', posterAlt: '海报', openArchive: '打开档案' },
  footer: { homeLabel: '返回首页', contactsLabel: '联系方式', archive: '个人档案 / 2026', identity: '研究者 / 构建者 / 音乐听众', email: '邮箱', github: 'GitHub' },
  error404: { kicker: '信号丢失', title: '这一页走丢了', copy: '你访问的页面不存在，或者已经被移走。回到主页，重新选一间屋子走进去。', home: '回到首页', research: '去看看研究' },
  loadError: { loading: '正在加载页面内容', title: '页面暂时无法加载', copy: '当前页面资源没有完成加载，请刷新后重试。', retry: '重新加载' },
  poster: { loading: '正在加载海报', failed: '海报预览暂不可用', retry: '重试图片', original: '查看原图' },
  empty: { honors: '这一分类暂时没有记录。', viewAll: '查看全部', works: '作品正在整理中，欢迎稍后回来看看。', concerts: '暂时还没有演唱会记录。', selectedWork: '精选内容正在整理中，可先浏览其他档案。' },
  status: { active: '进行中', published: '已发表', completed: '已完成', deployed: '已部署', 'open-source': '开放源码', planned: '计划中', archived: '已归档' },
  woodenFish: {
    title: '电子木鱼',
    strike: '敲击木鱼',
    count: '敲击次数',
    mute: '静音',
    noScript: '启用 JavaScript 后可敲击木鱼并计数。',
    unavailable: '声音暂不可用，敲击会继续计数。'
  },
  page: {
    home: {
      kicker: '个人档案 / 北京 · 2026',
      title: 'SONG NOTES',
      copy: '这里收录研究、已上线的作品，以及被音乐和现场照亮的生活切片。先从一个真实问题开始，再沿着证据走到可以使用的结果。',
      slideshow: {
        groupLabel: '首页照片轮播',
        roleDescription: '轮播',
        play: '播放照片轮播',
        pause: '暂停照片轮播',
        static: '系统偏好减少动态效果，照片轮播已静止',
        showPhoto: (current, total, name) => `显示第 ${current} 张，共 ${total} 张：${name}`,
        photos: { 1: '校园发言', 2: '校园影像', 3: '合影', 4: '舞台全景', 5: '演出屏幕', 6: '合影', 7: '舞台近景', 8: '秋日校园合照', 9: '校园活动', 10: 'KPL 总决赛门票', 11: '唱片与饮品', 12: '演唱会现场', 13: '熊猫' },
        status: {
          photoShown: (current, total, name) => `正在显示第 ${current} 张，共 ${total} 张：${name}`,
          photoSelected: (current, total, name) => `已选择第 ${current} 张，共 ${total} 张：${name}。高对比度模式下照片已隐藏。`,
          loadFailed: (name) => `${name}暂时无法加载，当前照片保持不变。`
        }
      }
    },
    academics: { kicker: '学业', title: '明日从此的坐标', copy: '绩点、标化与 AP 成绩，是努力留下的可读痕迹。' },
    honors: { kicker: '荣誉', title: '一步一步往上爬', copy: '奖项是坐标，不是终点；真正重要的是仍然保持向上的惯性。' },
    research: { kicker: '研究', title: '我不完美的梦，你陪着我想', copy: '从智慧农业到可解释 AI，把论文里的模型推向浏览器里能点开的产品。' },
    works: { kicker: '作品', title: '因为我已慢慢懂，努力就能成功', copy: '三个持续构建的小世界，记录想法如何离开纸面，成为可以使用或继续生长的成果。' },
    concerts: { kicker: '演唱会', title: '缘分让我们相遇乱世以外', copy: '演唱会足迹与海报，记录那些被灯光和合唱重新定义的夜晚。' },
    others: { kicker: '互动', title: '其他', copy: '敲击电子木鱼，按自己的节奏计数。' }
  }
} satisfies UiMessages
