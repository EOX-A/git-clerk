<script setup>
/**
 * Compact sidebar row activity badges indicating an in-flight AI generation/publish
 * task ("Running") or uncommitted local file edits ("Unsaved files").
 */
defineProps({ running: Boolean, unsaved: Boolean });
</script>

<template>
  <!-- Inline activity and dirty-file indicators beneath a session row title -->
  <span
    v-if="running || unsaved"
    class="mt-0.5 flex flex-wrap items-center gap-x-2 text-meta font-medium"
  >
    <!-- Active AI generation or publication indicator -->
    <span v-if="running" class="inline-flex items-center gap-1 text-primary">
      <span aria-hidden="true" class="size-2 rounded-full bg-current"></span>
      Running
    </span>

    <!-- Unsaved editor draft indicator -->
    <span v-if="unsaved" class="inline-flex items-center gap-1 text-muted">
      <span aria-hidden="true" class="size-1.5 rounded-full bg-current"></span>
      Unsaved files
    </span>
  </span>
</template>
