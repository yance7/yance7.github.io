<script setup lang="ts">
import WoodenFish from '../components/WoodenFish.vue'
import { useLocale } from '../i18n'

const { messages } = useLocale()
</script>

<template>
  <WoodenFish :copy="messages.woodenFish" />
</template>
