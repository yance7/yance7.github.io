<script setup lang="ts">
import { computed } from 'vue'
import { isConcertUpcoming } from '../data/concerts'
import { getLocalizedConcertSection, getLocalizedConcertState } from '../data/locales'
import { useLocale } from '../i18n'

defineProps<{ fragmentTargets?: boolean }>()

const { locale, messages } = useLocale()
const state = computed(() => getLocalizedConcertState(locale.value))
const section = computed(() => getLocalizedConcertSection(locale.value))
</script>

<template>
  <ol v-if="state.archive.length" class="shell-fallback-list" role="list" :aria-label="section.archive">
    <li v-for="concert in state.archive" :id="fragmentTargets ? `concert-${concert.id}` : undefined" :key="concert.id">
      <time :datetime="concert.date">{{ concert.date }}</time>
      <strong>{{ concert.artist }} — {{ concert.tour }}</strong>
      <span>{{ concert.venue }} · {{ isConcertUpcoming(concert, state.now) ? section.upcoming : section.attended }}</span>
    </li>
  </ol>
  <p v-else role="status">{{ messages.empty.concerts }}</p>
</template>
