import { describe, expect, it } from 'vitest'
import { quoteSongTitle, splitLyricChars } from '../src/utils/typography'

describe('lyric typography', () => {
  it('keeps closing punctuation with the preceding character', () => {
    expect(splitLyricChars('我不完美的梦，你陪着我想')).toEqual(['我', '不', '完', '美', '的', '梦，', '你', '陪', '着', '我', '想'])
  })

  it('leaves titles without closing punctuation unchanged', () => {
    expect(splitLyricChars('一步一步往上爬')).toEqual(['一', '步', '一', '步', '往', '上', '爬'])
  })

  it('uses the localized title quotation style for the same release data', () => {
    expect(quoteSongTitle('Light Years Away', 'en')).toBe('“Light Years Away”')
    expect(quoteSongTitle('光年之外', 'zh-CN')).toBe('「光年之外」')
    expect(quoteSongTitle('光年之外', 'zh-HK')).toBe('「光年之外」')
  })
})
