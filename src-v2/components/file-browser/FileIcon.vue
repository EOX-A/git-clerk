<script setup>
/**
 * Shared 24x24 stroke SVG icon component for file tabs, toolbar controls,
 * tree folders/files, and diff status badges.
 */
defineProps({ name: { type: String, default: "file" } });
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="size-4 shrink-0"
  >
    <!-- Close (X) icon -->
    <path v-if="name === 'close'" d="m6 6 12 12M18 6 6 18" />

    <!-- Undo and mirrored Redo arrow icons -->
    <path
      v-else-if="name === 'undo' || name === 'redo'"
      :transform="name === 'redo' ? 'translate(24 0) scale(-1 1)' : undefined"
      d="M9 4 3.5 9.5 9 15M4 9.5h10a6 6 0 0 1 0 12"
    />

    <!-- Folder expansion and back-navigation chevron -->
    <path v-else-if="name === 'chevron'" d="m9 5 7 7-7 7" />

    <!-- Pencil edit / rename icon -->
    <path v-else-if="name === 'edit'" d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4" />

    <!-- Trash delete icon -->
    <path
      v-else-if="name === 'trash'"
      d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"
    />

    <!-- Directory folder icon -->
    <path
      v-else-if="name === 'folder'"
      d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"
    />

    <!-- Git branch icon -->
    <g v-else-if="name === 'branch'">
      <circle cx="6" cy="5" r="3" />
      <circle cx="6" cy="19" r="3" />
      <circle cx="18" cy="5" r="3" />
      <path d="M6 8v8M18 8a11 11 0 0 1-9 11" />
    </g>

    <!-- Document sheet icon with optional plus, minus, or diff marks -->
    <g v-else>
      <path
        d="M14 2H5a1 1 0 0 0-1 1v18a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V8zM14 2v6h6"
      />
      <path
        v-if="name === 'file-plus' || name === 'file-diff'"
        d="M9 12h6m-3-3v6"
      />
      <path
        v-if="name === 'file-minus' || name === 'file-diff'"
        :d="name === 'file-diff' ? 'M9 18h6' : 'M9 14h6'"
      />
    </g>
  </svg>
</template>
