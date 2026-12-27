import { defineConfig } from "vite";

export default defineConfig({
  build: {
    outDir: "dist/browser",
    emptyOutDir: true,
    target: "es2022",
    minify: "oxc",
    sourcemap: true,
    lib: {
      entry: "src/browser.ts",
      formats: ["es"],
      fileName: () => "spinxd-viewer.js",
    },
  },
});
