import { describe, expect, it } from 'vitest'
import { pageEntries } from '../src/data/pageRegistry'
import {
  getLocalizedAcademics,
  getLocalizedCommunity,
  getLocalizedConcertSection,
  getLocalizedConcerts,
  getLocalizedHonorCategories,
  getLocalizedHonorScopeLabels,
  getLocalizedHonorSections,
  getLocalizedHonorStats,
  getLocalizedHonors,
  getLocalizedHomeCopy,
  getLocalizedNavItems,
  getLocalizedPageMeta,
  getLocalizedProjectSection,
  getLocalizedProjects,
  getLocalizedResearch,
  getLocalizedResearchMethodGroups,
  getLocalizedResearchMethods,
  getLocalizedResearchSections,
  getLocalizedWorlds
} from '../src/data/locales'
import { uiMessages } from '../src/i18n'
import { concertsCopy as zhCNConcertCopy } from '../src/data/locales/zh-CN/concerts'

const englishHeroContracts = [
  {
    key: 'academics' as const,
    heading: 'Academics',
    title: 'From here, tomorrow finds its course',
    credit: { artist: 'JJ Lin', song: '明日坐标', album: '明日坐标' }
  },
  {
    key: 'honors' as const,
    heading: 'Honors',
    title: 'Step by step, I keep climbing',
    credit: { artist: 'Jay Chou', song: '蜗牛', album: 'Fantasy Plus' }
  },
  {
    key: 'research' as const,
    heading: 'Research',
    title: 'You share this imperfect dream with me',
    credit: { artist: 'TFBOYS', song: '不完美小孩', album: '我们的时光' }
  },
  {
    key: 'works' as const,
    heading: 'Works',
    title: 'Little by little, I learned that effort can lead to success',
    credit: { artist: 'Silence Wang', song: '慢慢懂', album: '慢慢懂' }
  },
  {
    key: 'concerts' as const,
    heading: 'Concerts',
    title: 'Fate brought us together beyond this restless world',
    credit: { artist: 'G.E.M.', song: '光年之外', album: '' }
  }
] as const

function collectStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(collectStrings)

  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>)
      .flatMap(collectStrings)
  }

  return []
}

describe('English content hygiene', () => {
  it('uses the approved leadership institution names without changing roles or dates', () => {
    expect(getLocalizedCommunity('en').leadership.map(({ role, org, period }) => ({ role, org, period }))).toEqual([
      { role: 'President', org: 'iHOSA Science and Technology Innovation Club', period: '2025.09 — 2026.09' },
      { role: 'Vice President', org: 'Biology Club', period: '2025.09 — 2026.09' },
      { role: 'President', org: 'Student Institute for Self Management', period: '2025.09 — 2026.09' },
      { role: 'Vice President', org: 'Student Institute for Self Management', period: '2024.09 — 2025.09' }
    ])
  })

  const englishSources = [
    uiMessages.en,
    ...pageEntries.map(({ key }) => getLocalizedPageMeta('en', key)),
    getLocalizedNavItems('en'),
    getLocalizedWorlds('en'),
    getLocalizedHomeCopy('en'),
    getLocalizedAcademics('en'),
    getLocalizedHonors('en'),
    getLocalizedHonorCategories('en'),
    getLocalizedHonorScopeLabels('en'),
    getLocalizedHonorSections('en'),
    getLocalizedHonorStats('en'),
    // Citation payloads have their own formatting contracts, including BibTeX indentation.
    getLocalizedResearch('en').map(({ paper, ...item }) => ({
      ...item,
      paper: paper && { tag: paper.tag, doi: paper.doi, href: paper.href }
    })),
    getLocalizedResearchMethods('en'),
    getLocalizedResearchMethodGroups('en'),
    getLocalizedResearchSections('en'),
    getLocalizedProjects('en'),
    getLocalizedProjectSection('en'),
    getLocalizedConcerts('en'),
    getLocalizedConcertSection('en'),
    getLocalizedCommunity('en')
  ]

  it('does not use leading or trailing whitespace as a layout hack', () => {
    const strings = englishSources.flatMap(collectStrings)

    expect(strings.every((value) => value === value.trim())).toBe(true)
  })

  it('does not contain accidental repeated spaces', () => {
    const strings = englishSources.flatMap(collectStrings)

    expect(strings.filter((value) => / {2,}/.test(value))).toEqual([])
  })

  it('uses the approved English lyric titles and source-transparent credits', () => {
    for (const contract of englishHeroContracts) {
      expect(getLocalizedPageMeta('en', contract.key)).toMatchObject({
        heading: contract.heading,
        title: contract.title,
        epigraph: contract.title,
        credit: contract.credit
      })
      expect(uiMessages.en.page[contract.key].title).toBe(contract.title)
    }
  })

  it('promotes the section name to the English H1 and demotes the lyric to an epigraph', () => {
    for (const contract of englishHeroContracts) {
      const meta = getLocalizedPageMeta('en', contract.key)
      expect(meta.heading).toBe(contract.heading)
      expect(meta.heading).not.toBe(meta.title)
      expect(meta.epigraph).toBe(contract.title)
    }
    for (const locale of ['zh-CN', 'zh-HK'] as const) {
      for (const contract of englishHeroContracts) {
        const meta = getLocalizedPageMeta(locale, contract.key)
        expect(meta.heading).toBeUndefined()
        expect(meta.epigraph).toBeUndefined()
      }
    }
  })

  it('does not retain the old functional archive hero titles', () => {
    const oldTitles = [
      'Academic record',
      'Selected honors',
      'Research beyond the paper',
      'Building ideas into products',
      'Live music archive'
    ]

    const titles = englishHeroContracts.map(({ key }) => getLocalizedPageMeta('en', key).title)
    for (const oldTitle of oldTitles) expect(titles).not.toContain(oldTitle)
  })

  it('uses natural English labels for archive actions', () => {
    const strings = englishSources.flatMap(collectStrings)
    for (const legacy of [
      'Personal archive entrance',
      'Nine AP exams at 5',
      'Contact channels',
      'Enter project',
      'Explore academics',
      'Proof / links',
      'eight coordinates of sound'
    ]) {
      expect(strings).not.toContain(legacy)
    }

    expect(getLocalizedNavItems('en')[0]).toMatchObject({ desc: 'Personal archive overview' })
    expect(getLocalizedAcademics('en').sections.apArchive.copy).toContain('All nine completed AP exams received a 5')
    expect(uiMessages.en.common.proofLinks).toBe('Evidence & links')
    expect(uiMessages.en.actions.enterProject).toBe('View project')
    expect(uiMessages.en.actions.exploreAcademics).toBe('View academic profile')
  })

  it('keeps translated regional program names transparent and consistent', () => {
    for (const locale of ['zh-CN', 'zh-HK', 'en'] as const) {
      const records = getLocalizedHonors(locale)
      for (const id of ['beijing-sti-2026-second', 'chaoyang-jinpeng-2026-second', 'chaoyang-sti-2025-first']) {
        const record = records.find((honor) => honor.id === id)
        expect(record).toBeDefined()
        expect(`${record?.title} ${record?.org}`).not.toContain('Jinping')
      }
    }
  })

  it('uses natural Simplified Chinese for current concert-year copy', () => {
    expect(zhCNConcertCopy.currentYearMood(2, 1)).toBe('2 场已赴约，1 场待相见。')
  })

  it('keeps the AP project dossier fully localized in English', () => {
    const project = getLocalizedProjects('en').find(({ id }) => id === 'ap-microeconomics-notes')
    expect(project?.title).toBe('AP Micro Notes')
    expect(project?.description).toBe('An open Chinese-language AP Microeconomics study archive with structured course modules, economic diagrams, multiple-choice practice, FRQs, and worked explanations.')
    expect(project?.role).toBe('Content authoring · Curriculum design · Chart and build tooling')
    expect(collectStrings(project).some((value) => /[\u3400-\u9fff]/.test(value))).toBe(false)
    expect(getLocalizedProjectSection('en').copyPlural).toContain('open learning resources')
  })
})
