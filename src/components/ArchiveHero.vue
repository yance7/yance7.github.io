<script setup lang="ts">
import { computed } from 'vue'
import type { HeroCredit } from '../data/types'
import { quoteSongTitle, splitLyricChars } from '../utils/typography'
import { useLocale } from '../i18n'

const props = withDefaults(defineProps<{
  page: string
  error?: boolean
  kicker?: string
  heading?: string
  copy?: string
  credit?: HeroCredit | null
}>(), {
  error: false,
  kicker: '',
  heading: '',
  copy: '',
  credit: null
})
const { locale } = useLocale()
const isEnglish = computed(() => locale.value === 'en')
const lyricChars = computed(() => isEnglish.value ? [] : splitLyricChars(props.heading))
const accessibleTitle = computed(() => `${props.kicker} · ${props.heading}`)
</script>

<template>
  <section class="archive-hero" :class="{ 'archive-hero--error': error }">
    <div class="hero-main">
      <p class="hero-kicker">{{ kicker }}</p>
      <h1
        v-if="credit"
        v-reveal
        class="hero-title hero-lyric"
        :class="{ 'hero-works-title': page === 'works' && !isEnglish }"
        :aria-label="accessibleTitle"
      >
        <template v-if="isEnglish">{{ heading }}</template>
        <template v-else>
          <span v-for="(glyph, index) in lyricChars" :key="index" class="lyric-char" aria-hidden="true">{{ glyph }}</span>
        </template>
      </h1>
      <h1 v-else v-reveal class="hero-title hero-heading">{{ heading }}</h1>
      <p v-if="credit" class="lyric-credit">
        <b>{{ credit.artist }}</b>
        <span><i aria-hidden="true">/</i> {{ quoteSongTitle(credit.song, locale) }}</span>
        <cite class="lc-release"><i aria-hidden="true">/</i> {{ credit.release }}</cite>
      </p>
      <p class="hero-copy">{{ copy }}</p>
      <div class="hero-line" aria-hidden="true"><span></span></div>
    </div>
  </section>
</template>
