<script setup lang="ts">
import { listenForCodeTabs } from "@/scripts/code-tabs";
import { attachCopyButtons } from "@/scripts/copy-code";
import { onMounted, useTemplateRef, watch } from "vue";

const { html } = defineProps<{ html: string }>();

const article = useTemplateRef("article");

onMounted(() => {
  if (article.value) listenForCodeTabs(article.value);
});

watch(
  [article, () => html],
  ([element]) => {
    if (element) attachCopyButtons(element);
  },
  { flush: "post" },
);
</script>

<template>
  <!-- The classes are the ones PostDetails.astro puts on a post's body. -->
  <article
    ref="article"
    class="app-prose post-prose max-w-[40rem] prose-pre:bg-(--shiki-light-bg) dark:prose-pre:bg-(--shiki-dark-bg)"
    v-html="html"
  />
</template>
