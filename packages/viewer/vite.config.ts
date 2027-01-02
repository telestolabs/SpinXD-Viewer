import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const require = createRequire(import.meta.url);
const brandRoot = dirname(require.resolve("@telestolabs/brand/package.json"));

const readBrandLicence = (fileName: string): string =>
  readFileSync(join(brandRoot, "spinxd/fonts/licenses", fileName), "utf8").trim();

const brandNotices = (): Plugin => ({
  name: "spinxd-brand-notices",
  apply: "build",
  generateBundle() {
    const source = [
      "# Third-party font notices",
      "",
      "SpinXD Viewer bundles Archivo and Geist Mono from @telestolabs/brand.",
      "Both font families are licensed under the SIL Open Font License 1.1.",
      "",
      "## Archivo",
      "",
      readBrandLicence("Archivo-OFL.txt"),
      "",
      "## Geist Mono",
      "",
      readBrandLicence("GeistMono-OFL.txt"),
      "",
    ].join("\n");
    this.emitFile({
      type: "asset",
      fileName: "THIRD-PARTY-NOTICES.md",
      source,
    });
  },
});

const inlineWorkerCleanup = (): Plugin => ({
  name: "spinxd-inline-worker-cleanup",
  apply: "build",
  generateBundle(_options, bundle) {
    for (const [fileName, output] of Object.entries(bundle)) {
      if (fileName.includes("loudness.worker-") && fileName.endsWith(".map")) {
        delete bundle[fileName];
        continue;
      }
      if (output.type === "chunk") {
        output.code = output.code.replace(
          /\/\/# sourceMappingURL=loudness\.worker-[^"\\\s]+\.js\.map/g,
          "",
        );
      }
    }
  },
});

export default defineConfig(({ mode }) => {
  if (mode === "browser") {
    return {
      plugins: [inlineWorkerCleanup()],
      worker: {
        format: "iife",
      },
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
    };
  }

  if (mode === "lib") {
    return {
      plugins: [brandNotices(), inlineWorkerCleanup()],
      worker: {
        format: "iife",
      },
      build: {
        outDir: "dist",
        emptyOutDir: true,
        target: "es2022",
        minify: false,
        sourcemap: true,
        lib: {
          entry: {
            index: "src/index.ts",
            element: "src/element.ts",
            browser: "src/browser.ts",
          },
          formats: ["es"],
          fileName: (_format, entryName) => `${entryName}.js`,
        },
        rollupOptions: {
          output: {
            chunkFileNames: "chunks/[name]-[hash].js",
          },
        },
      },
    };
  }

  return {
    test: {
      css: true,
    },
  };
});
