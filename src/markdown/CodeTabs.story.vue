<script setup lang="ts">
import type { StoryControlSet } from "@/stories/controls";
import PanelControls from "@/stories/PanelControls.vue";
import PostBody from "@/stories/PostBody.vue";
import PreviewControls from "@/stories/PreviewControls.vue";

const examples = import.meta.glob<string>("./examples/*.md", {
  query: "?html",
  import: "default",
  eager: true,
});

const controls: StoryControlSet = {
  example: {
    type: "select",
    title: "example",
    options: {
      sandboxes: "four tools",
      languages: "two languages",
      plain: "no tabs",
    },
  },
  width: { type: "slider", title: "width", min: 280, max: 640, step: 10 },
};

function initState() {
  return { example: "sandboxes", width: 640 };
}
</script>

<template>
  <Story
    title="Code tabs"
    group="posts"
    auto-props-disabled
    :layout="{ type: 'grid', width: '100%' }"
  >
    <Variant title="In a post" :init-state="initState">
      <template #default="{ state }">
        <PreviewControls :controls="controls" :state="state" />
        <div :style="{ width: `${state.width}px`, maxWidth: '100%' }">
          <PostBody :html="examples[`./examples/${state.example}.md`]!" />
        </div>
      </template>

      <template #controls="{ state }">
        <PanelControls :controls="controls" :state="state" />
      </template>
    </Variant>
  </Story>
</template>

<docs lang="md">
# Code tabs

One code example for several tools or languages, as a post renders it. The tabs
hang under the code, and the copy button sits in its corner.

Click a tab, or focus one and use the arrow keys, Home and End. The block keeps
the height of its tallest example, so the tabs hold still.

Below 480px, only the open tab shows its full label. Narrow the width to see it.
</docs>
