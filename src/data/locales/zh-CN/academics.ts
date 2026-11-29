import { apScores, stats } from '../../academics.ts'
import type { AcademicsLocaleCopy } from '../types.ts'

export const academicsCopy = {
  stats: stats.map((item) => ({ ...item })),
  apScores: apScores.map((item) => ({ ...item })),
  sections: {
    scoreboard: { label: 'SCOREBOARD', title: '数字记录结果，', accent: '过程沉淀坐标', copy: '绩点、标化与英语能力测试，是努力留下的可读痕迹。' },
    apArchive: { label: 'AP ARCHIVE', title: 'AP 成绩', accent: '档案', copy: '9 门已完成的 AP 考试均获 5 分，另有 3 门十二年级课程进行中。', panelLabel: 'AP SCORE / 2024—2026 · 9 门获 5 分 · 3 门进行中', inProgressLabel: '进行中' }
  }
} satisfies AcademicsLocaleCopy
