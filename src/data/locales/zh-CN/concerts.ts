import { concerts } from '../../concerts.ts'
import type { ConcertLocaleCopy } from '../types.ts'

export const concertsCopy = {
  entities: Object.fromEntries(concerts.map((item) => [item.id, { artist: item.artist, tour: item.tour, venue: item.venue }])) as ConcertLocaleCopy['entities'],
  moods: { '2024': '第一次走进鸟巢，灯光亮起的瞬间，世界安静了。', '2025': '从春到冬，五场现场，五次被音乐重新定义的夜晚。' },
  currentYearMood: (attended, upcoming) => `${attended} 场已赴约，${upcoming} 场待相见。`,
  section: { label: 'LIVE ARCHIVE', title: '现场是', accent: '另一种记忆', copy: '拖动海报浏览演出，也可用方向按钮逐场查看。', archive: '演唱会档案', previous: '上一场', next: '下一场', pause: '暂停海报滑动', resume: '继续海报滑动', attended: '已赴约', upcoming: '待相见', venues: '场馆', artists: '艺人', posters: '张海报', total: '总现场', recorded: '已记录的演出', showUnit: '场' }
} satisfies ConcertLocaleCopy
