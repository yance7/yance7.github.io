export type Status =
  | 'active'
  | 'completed'
  | 'published'
  | 'deployed'
  | 'open-source'
  | 'planned'
  | 'archived'

type ProofType = 'paper' | 'source' | 'demo' | 'dataset' | 'experiment' | 'deployment'
export type HonorScope = 'international' | 'national' | 'regional' | 'pending'
/** Filters cover the three verifiable scopes; pending records stay in "all". */
export type HonorFilter = 'all' | Exclude<HonorScope, 'pending'>
export type NonEmptyArray<T> = [T, ...T[]]
export type { PageKey } from './pageRegistry.ts'
import type { PageKey } from './pageRegistry.ts'

interface ProofLink {
  type: ProofType
  label: string
  value: string
  href: string
  external?: boolean
}

export interface Metric {
  label: string
  value: string
  note?: string
}

interface Methodology {
  question: string
  hypothesis: string
  method: string
  prototype: string
  result: string
  next: string
}

interface ResearchPaper {
  doi: string
  tag: string
  href: string
}

interface MaterialRequest {
  label: string
  href: string
}

export interface ResearchItem {
  id: string
  date: string
  title: string
  text: string
  tag: string
  org: string
  status?: Status
  metrics?: Metric[]
  methodology?: Methodology
  paper?: ResearchPaper
  link?: string
  citation?: string
  proof?: ProofLink[]
  materialRequest?: MaterialRequest
  updatedAt: string
}

export interface ResearchMethod {
  label: string
  en: string
  cat: string
}

export interface ResearchMethodGroup {
  id: string
  label: string
  en: string
  description: string
  items: ResearchMethod[]
}

type ProjectTone = 'aqua' | 'gold' | 'violet'
type ProjectAction = 'live' | 'repository'

interface ProjectStoryChapter {
  label: string
  title: string
  detail: string
  href?: string
}

interface ProjectStory {
  label: string
  note: string
  chapters: ProjectStoryChapter[]
  sequenceLabel: string
  sequence: string[]
  proof: ProofLink[]
}

export interface Project {
  id: string
  action: ProjectAction
  title: string
  en: string
  domain: string
  role: string
  stack: string[]
  value: string
  description: string
  href: string
  github?: string
  discipline: string
  tone: ProjectTone
  status: Status
  updatedAt: string
  story: ProjectStory
}

export interface Concert {
  id: string
  date: string
  artist: string
  tour: string
  venue: string
  poster: ConcertPoster
  note?: string
}

export interface ConcertPoster {
  file: string
  width: number
  height: number
  /** Focal point for the cropped thumbnail. The lightbox shows the original. */
  cropPosition?: string
}

export interface Honor {
  id: string
  date: string
  title: string
  org: string
  scope: HonorScope
  /** Same-caliber participants, rank, or ratio verified for this award round. */
  evidence?: string
  /** Official source backing the scope and evidence. */
  source?: string
}

export type AcademicStat = Metric

interface ApScoreBase {
  name: string
  en: string
  year: string
}

export type ApScore =
  | (ApScoreBase & { score: number; status: 'done' })
  | (ApScoreBase & { score: null; status: 'pending' })

export interface Leadership {
  role: string
  org: string
  period: string
  note: string
}

export interface Activity {
  id: string
  title: string
  period: string
  org: string
  detail: string
  featured: boolean
}

export interface SiteNavItem {
  key: PageKey
  label: string
  href: string
  desc: string
}

export interface HeroCredit {
  artist: string
  song: string
  album: string
}

export interface LightboxMeta {
  artist: string
  tour: string
}

export interface LightboxPayload {
  images: NonEmptyArray<string>
  index: number
  meta?: LightboxMeta | null
}

export interface PageMeta {
  kicker: string
  title: string
  /** Rendered H1. English archive pages use the section name; defaults to the lyric title. */
  heading?: string
  /** Small lyric inscription rendered beneath the heading on English archive pages. */
  epigraph?: string
  documentTitle: string
  copy: string
  /** Latest substantive update to this locale's page copy, when it differs from shared data. */
  contentUpdatedAt?: string
  credit?: HeroCredit
  /** Accurate description of the social share image, when the title is not descriptive. */
  imageAlt?: string
}

export interface World {
  key: PageKey
  no: string
  label: string
  icon: string
  href: string
  desc: string
  accent: 'aqua' | 'violet' | 'gold'
}

export interface PageMetadata {
  updatedAt: string
}
