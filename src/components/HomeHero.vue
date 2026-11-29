<script setup lang="ts">
import '../styles/home-hero.css'
import { computed, ref } from 'vue'
import { getLocalizedHomeCopy } from '../data/locales'
import { useHomeHeroIntro } from '../composables/useHomeHeroIntro'
import { useLocale } from '../i18n'
import HomeProjectVideos from './HomeProjectVideos.vue'
import HomeHeroParticles from './HomeHeroParticles.vue'
import HomeHeroSlideshow from './HomeHeroSlideshow.vue'
import HomeHeroTouchFeedback from './HomeHeroTouchFeedback.vue'
import HomeHeroTypewriter from './HomeHeroTypewriter.vue'
import LocaleSuggestion from './LocaleSuggestion.vue'

const props = defineProps<{ runtimeEnabled: boolean }>()
const { locale, messages } = useLocale()
const home = computed(() => getLocalizedHomeCopy(locale.value))
const greeting = computed(() => home.value.heroGreeting)
const statement = computed(() => home.value.heroStatement)
const { state, animateParticles, isIntroActive, introStartedAt, fontState, completeIntro } = useHomeHeroIntro(greeting, statement)
const visual = ref<HTMLElement | null>(null)
</script>

<template>
  <section class="home-hero" :data-intro-state="state" aria-labelledby="home-hero-title">
    <div class="home-hero-grid" aria-hidden="true"></div>

    <div class="home-hero-inner">
      <div class="home-hero-copy">
        <p class="home-hero-kicker">{{ messages.page.home.kicker }}</p>

        <h1 id="home-hero-title" class="home-hero-title sr-only">{{ home.heroGreeting }} {{ home.heroStatement }}</h1>

        <HomeHeroTypewriter
          :greeting="greeting"
          :statement="statement"
          :intro-started-at="introStartedAt"
          :font-state="fontState"
          @complete="completeIntro"
        />
      </div>

      <div class="home-hero-media">
        <div ref="visual" class="home-hero-visual">
          <HomeHeroSlideshow
            :container="visual"
            :intro-ready="!isIntroActive"
            :controls-enabled="props.runtimeEnabled"
            :messages="messages.page.home.slideshow"
          />
          <HomeHeroParticles
            :animate-intro="animateParticles"
            :intro-started-at="introStartedAt"
            :runtime-enabled="props.runtimeEnabled"
          />
          <LocaleSuggestion v-if="locale === 'zh-CN'" />
        </div>
        <HomeProjectVideos />
      </div>
    </div>

    <HomeHeroTouchFeedback />
  </section>
</template>
