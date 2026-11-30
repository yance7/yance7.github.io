<script setup lang="ts">
import { computed } from 'vue'
import { useLocale } from '../i18n'
import StatusBadge from './StatusBadge.vue'
import YanceButton from './YanceButton.vue'
import type { Project } from '../data/types'

const props = withDefaults(defineProps<{ project: Project; index?: number }>(), { index: 0 })
const { locale, messages } = useLocale()
const projectNo = computed(() => String(props.index + 1).padStart(2, '0'))
const chapterCount = computed(() => String(props.project.story.chapters.length).padStart(2, '0'))
const primaryActionLabel = computed(() => (
  props.project.action === 'repository'
    ? messages.value.actions.viewOnGitHub
    : messages.value.actions.enterProject
))
const secondaryWordmark = computed(() => (
  locale.value === 'en' || props.project.title === props.project.en
    ? ''
    : props.project.en
))
</script>

<template>
  <article
    :id="`project-${project.id}`"
    class="showcase"
    :class="project.tone"
    :data-project="project.id"
    v-reveal="{ delay: index * 50 }"
    v-pointer-sheen
  >
    <header class="sc-dossier-head">
      <div class="sc-file-code">
        <span>{{ messages.common.project }} {{ projectNo }}</span>
        <span>{{ project.discipline }}</span>
      </div>
      <div class="sc-head-status">
        <StatusBadge :status="project.status" />
        <a
          :href="project.href"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="`${messages.actions.enterProject}: ${project.domain}`"
        >{{ project.domain }} <span aria-hidden="true">↗</span></a>
      </div>
    </header>

    <div class="sc-dossier-main">
      <div class="sc-identity">
        <span class="sc-index" aria-hidden="true">{{ projectNo }}</span>
        <div class="sc-identity-copy">
          <p class="sc-overline">{{ project.discipline }}</p>
          <h3>
            <span>{{ project.title }}</span>
            <small
              v-if="secondaryWordmark"
              class="sc-wordmark"
            >{{ secondaryWordmark }}</small>
          </h3>
          <p class="sc-value">{{ project.value }}</p>
        </div>
      </div>

      <div class="sc-summary">
        <span class="sc-meta-label">{{ messages.common.projectNote }}</span>
        <p class="sc-desc">{{ project.description }}</p>
        <div class="sc-actions">
          <YanceButton
            :href="project.href"
            target="_blank"
            rel="noopener noreferrer"
            variant="primary"
          >
            {{ primaryActionLabel }}
            <template #trailing>→</template>
          </YanceButton>
          <YanceButton
            v-if="project.github"
            :href="project.github"
            target="_blank"
            rel="noopener noreferrer"
            variant="secondary"
          >
            {{ messages.actions.sourceCode }}
            <template #trailing>→</template>
          </YanceButton>
        </div>
      </div>
    </div>

    <div class="sc-body">
      <section class="sc-story" :aria-label="`${project.title} ${messages.accessibility.projectStory}`">
        <div class="sc-story-head">
          <div class="sc-story-ident">
            <span class="sc-meta-label">PROJECT STORY</span>
            <span class="sc-story-count">{{ chapterCount }} {{ messages.common.chapters }}</span>
          </div>
          <p>{{ project.story.note }}</p>
        </div>

        <div class="sc-chapters">
          <component
            :is="chapter.href ? 'a' : 'div'"
            v-for="chapter in project.story.chapters"
            :key="chapter.label"
            class="sc-chapter"
            :href="chapter.href"
          >
            <span>{{ chapter.label }}</span>
            <strong>{{ chapter.title }}</strong>
            <p>{{ chapter.detail }}</p>
            <small v-if="chapter.href">{{ messages.actions.openResearch }} <span aria-hidden="true">→</span></small>
          </component>
        </div>

        <div class="sc-sequence">
          <span class="sc-meta-label">{{ project.story.sequenceLabel }}</span>
          <ol>
            <li v-for="(step, stepIndex) in project.story.sequence" :key="step">
              <b>{{ String(stepIndex + 1).padStart(2, '0') }}</b>
              <span>{{ step }}</span>
            </li>
          </ol>
        </div>

        <div v-if="project.story.proof.length" class="sc-proof-row">
          <span class="sc-meta-label">{{ messages.common.proofLinks }}</span>
          <div class="sc-proof-links">
            <a
              v-for="proof in project.story.proof"
              :key="proof.label"
              :href="proof.href"
              :target="proof.external ? '_blank' : undefined"
              :rel="proof.external ? 'noopener noreferrer' : undefined"
              class="y-archive-link"
            >
              <span>{{ proof.label }}</span>
              <strong>{{ proof.value }}</strong>
              <span aria-hidden="true">{{ proof.external ? '↗' : '→' }}</span>
            </a>
          </div>
        </div>
      </section>

      <div class="sc-meta-row">
        <div class="sc-role">
          <span class="sc-meta-label">{{ messages.common.role }}</span>
          <span>{{ project.role }}</span>
        </div>
        <div class="sc-stack">
          <span class="sc-meta-label">{{ messages.common.stack }}</span>
          <div class="sc-tags">
            <span v-for="tech in project.stack" :key="tech" class="sc-tag">{{ tech }}</span>
          </div>
        </div>
      </div>
    </div>
  </article>
</template>
