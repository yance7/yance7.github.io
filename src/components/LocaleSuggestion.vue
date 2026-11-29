<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { buildLocalizedPageHref, localeRegistry } from '../i18n/locales'
import { getHomeLocaleSuggestion, rememberLocaleChoice, rememberLocaleDismissal } from '../i18n/localeSuggestion'

const target = ref<ReturnType<typeof getHomeLocaleSuggestion>>(null)

function hideSuggestion() {
  target.value = null
}

function dismissSuggestion() {
  if (!target.value) return
  rememberLocaleDismissal()
  hideSuggestion()
}

function handlePageShow(event: PageTransitionEvent) {
  if (event.persisted) hideSuggestion()
}

onMounted(() => {
  target.value = getHomeLocaleSuggestion()
  if (!target.value) return
  window.addEventListener('hashchange', dismissSuggestion)
  window.addEventListener('pagehide', dismissSuggestion)
  window.addEventListener('pageshow', handlePageShow)
})

onUnmounted(() => {
  window.removeEventListener('hashchange', dismissSuggestion)
  window.removeEventListener('pagehide', dismissSuggestion)
  window.removeEventListener('pageshow', handlePageShow)
})
</script>

<template>
  <div v-if="target" class="locale-suggestion" role="group" aria-label="语言建议" data-home-hero-control>
    <a
      :href="buildLocalizedPageHref('home', target)"
      :lang="localeRegistry[target].htmlLang"
      :hreflang="localeRegistry[target].htmlLang"
      @click="rememberLocaleChoice(target)"
    >{{ localeRegistry[target].nativeName }}</a>
    <button type="button" aria-label="关闭语言建议" @click="dismissSuggestion">×</button>
  </div>
</template>
