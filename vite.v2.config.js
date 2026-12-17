import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { viteStaticCopy } from "vite-plugin-static-copy";

// Serve the same standalone PDF.js assets in dev and in the release image.
export function pdfPreviewAssets() {
  const directory = fileURLToPath(
    new URL("./node_modules/pdfjs-dist/", import.meta.url),
  );
  return viteStaticCopy({
    targets: [
      ...["build/pdf.min", "build/pdf.worker.min", "web/pdf_viewer"].map(
        (name) => ({
          src: directory + name + ".mjs",
          dest: "pdfjs",
          rename: name.split("/")[1] + ".js",
        }),
      ),
      {
        src:
          directory +
          "{LICENSE,cmaps,standard_fonts,wasm,iccs,web/pdf_viewer.css,web/images}",
        dest: "pdfjs",
      },
    ],
  });
}

export default defineConfig({
  root: fileURLToPath(new URL("./src-v2", import.meta.url)),
  base: "./",
  envDir: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: fileURLToPath(new URL("./public", import.meta.url)),
  cacheDir: "../node_modules/.vite-v2",
  plugins: [
    vue({
      template: {
        compilerOptions: {
          isCustomElement: (tag) => tag.includes("eox-"),
        },
      },
    }),
    tailwindcss(),
    pdfPreviewAssets(),
  ],
  server: {
    port: 3001,
    strictPort: true,
  },
  envPrefix: ["GITCLERK_USERNAME", "GITCLERK_EMAIL", "GITCLERK_PROFILE_NAME"],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src-v2", import.meta.url)),
    },
  },
  build: {
    outDir: "../dist-v2",
    emptyOutDir: true,
  },
});
