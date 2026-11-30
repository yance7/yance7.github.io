<script setup lang="ts">
import YanceButton from '../components/YanceButton.vue'
import { buildLocalizedPageHref, useLocale } from '../i18n'

const { locale, messages } = useLocale()
</script>

<template>
  <div class="page-404">
    <section class="archive-hero archive-hero--error">
      <div class="hero-main">
        <p class="hero-kicker">{{ messages.error404.kicker }}</p>
        <h1 class="hero-title hero-heading">{{ messages.error404.title }}</h1>
        <p class="hero-copy">{{ messages.error404.copy }}</p>
        <div class="error-actions">
          <YanceButton :href="buildLocalizedPageHref('home', locale)" variant="primary" v-magnetic>
            {{ messages.error404.home }}
            <template #trailing>→</template>
          </YanceButton>
          <YanceButton :href="buildLocalizedPageHref('research', locale)" variant="secondary" v-magnetic>
            {{ messages.error404.research }}
            <template #trailing>→</template>
          </YanceButton>
        </div>
      </div>
    </section>
  </div>
</template>
