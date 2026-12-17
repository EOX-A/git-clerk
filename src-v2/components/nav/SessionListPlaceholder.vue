<script setup>
/**
 * Theme-aware skeleton shimmer rows for the sidebar session list during
 * initial startup and sequential page fetches, respecting reduced motion.
 */
defineProps({ rows: { type: Number, default: 6 } });
</script>

<template>
  <!-- Non-interactive placeholder rows mirroring session icon, title, and metadata geometry -->
  <div aria-hidden="true" class="space-y-px">
    <div v-for="row in rows" :key="row" class="flex gap-2.5 px-2.5 py-2">
      <!-- Status icon skeleton -->
      <span class="session-placeholder mt-0.5 size-4 shrink-0 rounded"></span>

      <!-- Two-line title and PR metadata skeleton with staggered widths -->
      <div class="min-w-0 flex-1">
        <span
          :class="row % 3 === 0 ? 'w-2/3' : row % 2 === 0 ? 'w-full' : 'w-4/5'"
          class="session-placeholder mt-1 block h-3.5 rounded"
        ></span>
        <span class="session-placeholder mt-2 block h-2.5 w-3/5 rounded"></span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.session-placeholder {
  position: relative;
  overflow: hidden;
  background: var(--border-soft);
}

.session-placeholder::after {
  position: absolute;
  inset: 0;
  content: "";
  background: linear-gradient(
    90deg,
    transparent,
    color-mix(in srgb, var(--elev) 65%, transparent),
    transparent
  );
  transform: translateX(-100%);
  animation: session-shimmer 1.4s ease-in-out infinite;
}

@keyframes session-shimmer {
  to {
    transform: translateX(100%);
  }
}

/* Disable the animated sweep when the user prefers reduced motion. */
@media (prefers-reduced-motion: reduce) {
  .session-placeholder::after {
    animation: none;
    display: none;
  }
}
</style>
