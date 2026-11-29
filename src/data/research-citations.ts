export const citationFormats = [
  { id: 'apa', label: 'APA 7' },
  { id: 'mla', label: 'MLA 9' },
  { id: 'vancouver', label: 'Vancouver' },
  { id: 'gbt', label: 'GB/T 7714-2025' },
  { id: 'bibtex', label: 'BibTeX' }
] as const

export type CitationFormat = typeof citationFormats[number]['id']
export type CitationSet = Record<CitationFormat, { text: string; html?: string }>

interface Author {
  given: string
  family: string
}

function formatAuthors(first: Author, second?: Author) {
  const authors = second ? [first, second] : [first]
  return {
    apa: authors.map(({ family, given }) => family + ', ' + given[0] + '.').join(', & '),
    mla: first.family + ', ' + first.given + (second ? ', and ' + second.given + ' ' + second.family : ''),
    vancouver: authors.map(({ family, given }) => family + ' ' + given[0]).join(', '),
    gbt: authors.map(({ family, given }) => family + ' ' + given).join(', '),
    bibtex: authors.map(({ family, given }) => family + ', ' + given).join(' and ')
  }
}

function withItalics(before: string, italic: string, after: string) {
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return {
    text: before + italic + after,
    html: escape(before) + '<i>' + escape(italic) + '</i>' + escape(after)
  }
}

// IEEE Xplore 11605650 and the IEEE Crossref deposit for the corresponding DOI.
const conference = {
  authors: formatAuthors({ given: 'Ce', family: 'Yan' }),
  model: 'FishFreshNetV1',
  subtitle: 'A Lightweight and Explainable Framework Based on Attention Mechanism for Fish Freshness Assessment',
  venue: '2026 3rd International Conference on Image Processing and Artificial Intelligence',
  acronym: 'ICIPAI',
  publisher: 'IEEE',
  year: 2026,
  meeting: '2026 May 15-17; Zhengzhou, China',
  pageStart: '379',
  pageEnd: '383',
  key: '11605650',
  doi: '10.1109/ICIPAI70034.2026.11605650'
}
const conferenceTitle = conference.model + ': ' + conference.subtitle
const subtitleLower = conference.subtitle.toLowerCase()
const conferenceSentenceCase = conference.model + ': ' + conference.subtitle[0] + subtitleLower.slice(1)
const conferenceVenue = conference.venue + ' (' + conference.acronym + ')'
const conferencePageEndShort = conference.pageEnd.slice(-2)
const conferenceDoiUrl = 'https://doi.org/' + conference.doi

export const fishFreshNetPublication = {
  doi: conference.doi,
  citations: {
    apa: withItalics(
      conference.authors.apa + ' (' + conference.year + '). ' + conferenceSentenceCase + '. In ',
      conferenceVenue,
      ' (pp. ' + conference.pageStart + '–' + conference.pageEnd + '). ' + conference.publisher + '. ' + conferenceDoiUrl
    ),
    mla: withItalics(
      conference.authors.mla + '. “' + conferenceTitle + '.” ',
      conferenceVenue,
      ', ' + conference.publisher + ', ' + conference.year + ', pp. ' + conference.pageStart + '–' + conferencePageEndShort + ', ' + conferenceDoiUrl + '.'
    ),
    vancouver: {
      text: conference.authors.vancouver + '. ' + conference.model + ': ' + subtitleLower + '. In: ' + conferenceVenue + '; ' + conference.meeting + '. [place unknown]: ' + conference.publisher + '; ' + conference.year + '. p. ' + conference.pageStart + '-' + conferencePageEndShort + '. doi: ' + conference.doi + '.'
    },
    gbt: {
      text: conference.authors.gbt + '. ' + conferenceTitle + '[C/OL]//' + conferenceVenue + ', ' + conference.year + ': ' + conference.pageStart + '-' + conference.pageEnd + '. ' + conferenceDoiUrl + '.'
    },
    bibtex: {
      text: [
        '@inproceedings{' + conference.key + ',',
        '  author = {' + conference.authors.bibtex + '},',
        '  title = {{' + conference.model + '}: ' + conference.subtitle + '},',
        '  booktitle = {' + conference.venue + ' ({' + conference.acronym + '})},',
        '  publisher = {' + conference.publisher + '},',
        '  year = {' + conference.year + '},',
        '  pages = {' + conference.pageStart + '--' + conference.pageEnd + '},',
        '  doi = {' + conference.doi + '}',
        '}'
      ].join('\n')
    }
  } satisfies CitationSet
}

// EDP Sciences' Crossref deposit and the published article's first page.
const journalArticle = {
  authors: formatAuthors({ given: 'Ce', family: 'Yan' }, { given: 'Xin', family: 'Luo' }),
  title: 'The Effects of Different Exogenous Enhancers on Maize Growth and Their Mechanisms',
  journal: 'BIO Web of Conferences',
  journalAbbreviation: 'BIO Web Conf.',
  year: 2026,
  date: 'Jun 10',
  volume: 237,
  articleNumber: '02029',
  key: 'bioconf202623702029',
  doi: '10.1051/bioconf/202623702029'
}
const articleSentenceCase = journalArticle.title[0] + journalArticle.title.slice(1).toLowerCase()
const articleDoiUrl = 'https://doi.org/' + journalArticle.doi

export const maizeGrowthPublication = {
  doi: journalArticle.doi,
  citations: {
    apa: withItalics(
      journalArticle.authors.apa + ' (' + journalArticle.year + '). ' + articleSentenceCase + '. ',
      journalArticle.journal + ', ' + journalArticle.volume,
      ', Article ' + journalArticle.articleNumber + '. ' + articleDoiUrl
    ),
    mla: withItalics(
      journalArticle.authors.mla + '. “' + journalArticle.title + '.” ',
      journalArticle.journal,
      ', vol. ' + journalArticle.volume + ', ' + journalArticle.year + ', ' + articleDoiUrl + '.'
    ),
    vancouver: {
      text: journalArticle.authors.vancouver + '. ' + articleSentenceCase + '. ' + journalArticle.journalAbbreviation + ' ' + journalArticle.year + ' ' + journalArticle.date + ';' + journalArticle.volume + ':' + journalArticle.articleNumber + '. doi: ' + journalArticle.doi + '.'
    },
    gbt: {
      text: journalArticle.authors.gbt + '. ' + journalArticle.title + '[J/OL]. ' + journalArticle.journal + ', ' + journalArticle.year + ', ' + journalArticle.volume + ': ' + journalArticle.articleNumber + '. ' + articleDoiUrl + '.'
    },
    bibtex: {
      text: [
        '@article{' + journalArticle.key + ',',
        '  author = {' + journalArticle.authors.bibtex + '},',
        '  title = {' + journalArticle.title + '},',
        '  journal = {' + journalArticle.journal.replace('BIO', '{BIO}') + '},',
        '  year = {' + journalArticle.year + '},',
        '  volume = {' + journalArticle.volume + '},',
        '  pages = {' + journalArticle.articleNumber + '},',
        '  doi = {' + journalArticle.doi + '}',
        '}'
      ].join('\n')
    }
  } satisfies CitationSet
}
