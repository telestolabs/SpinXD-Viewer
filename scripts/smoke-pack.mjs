import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const chartDir = join(root, "packages/chart");
const viewerDir = join(root, "packages/viewer");
const tscBin = join(root, "node_modules/typescript/bin/tsc");
const npmExecPath = process.env.npm_execpath;

const RUN_TIMEOUT = 180_000;
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".srtb": "application/json; charset=utf-8",
  ".wav": "audio/wav",
};

const runNpm = (args, cwd) => {
  if (npmExecPath) {
    return execFileSync(process.execPath, [npmExecPath, ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: RUN_TIMEOUT,
    });
  }
  return execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", args, {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: RUN_TIMEOUT,
  });
};

const runNode = (args, cwd) =>
  execFileSync(process.execPath, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: RUN_TIMEOUT,
  });

const packWorkspace = (packageDir, destination) => {
  const output = runNpm(["pack", "--json", "--pack-destination", destination], packageDir);
  const parsed = JSON.parse(output);
  const entry = parsed[0];
  if (!entry?.filename || !Array.isArray(entry.files)) {
    throw new Error(`npm pack did not return a file list for ${packageDir}`);
  }
  return {
    filename: entry.filename,
    path: join(destination, entry.filename),
    files: new Set(entry.files.map((file) => file.path)),
  };
};

const requireFiles = (label, packed, expected) => {
  const missing = expected.filter((file) => !packed.files.has(file));
  if (missing.length > 0) {
    throw new Error(`${label} tarball is missing: ${missing.join(", ")}`);
  }
};

const createStaticServer = (directory) =>
  new Promise((resolveServer, rejectServer) => {
    const server = createServer(async (request, response) => {
      try {
        const pathname = decodeURIComponent(
          new URL(request.url ?? "/", "http://localhost").pathname,
        );
        const filePath = resolve(directory, `.${pathname}`);
        if (filePath !== directory && !filePath.startsWith(`${directory}/`)) {
          response.statusCode = 403;
          response.end("Forbidden");
          return;
        }
        const body = readFileSync(filePath);
        response.setHeader(
          "content-type",
          MIME_TYPES[extname(filePath)] ?? "application/octet-stream",
        );
        response.end(body);
      } catch {
        response.statusCode = 404;
        response.end("Not found");
      }
    });
    server.on("error", rejectServer);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        rejectServer(new Error("static server did not start"));
        return;
      }
      resolveServer({ server, baseURL: `http://127.0.0.1:${address.port}` });
    });
  });

const checkBrowserExamples = async (plainDir) => {
  const { server, baseURL } = await createStaticServer(plainDir);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });

    await page.goto(`${baseURL}/examples/plain.html`);
    await page.waitForFunction(
      () => {
        const element = document.querySelector("spinxd-viewer");
        const mount = element?.shadowRoot?.querySelector("[data-testid='spinxd-element-mount']");
        const host = mount?.querySelector(".spinxd-viewer");
        return host?.dataset.state === "ready";
      },
      null,
      { timeout: 20_000 },
    );
    await page.getByTestId("viewer-controls").waitFor({ state: "visible" });
    await page.getByTestId("viewer-canvas").waitFor({ state: "visible" });

    await page.goto(`${baseURL}/examples/javascript.html`);
    await page.waitForFunction(
      () => document.querySelector("#preview .spinxd-viewer")?.dataset.state === "ready",
      null,
      { timeout: 20_000 },
    );
    await page.getByTestId("viewer-controls").waitFor({ state: "visible" });
    await page.getByTestId("viewer-canvas").waitFor({ state: "visible" });

    if (errors.length > 0) {
      throw new Error(`browser examples reported errors: ${errors.join("; ")}`);
    }
  } finally {
    await browser.close();
    await new Promise((resolveClose) => server.close(() => resolveClose()));
  }
};

const tempDir = mkdtempSync(join(tmpdir(), "spinxd-pack-smoke-"));
try {
  if (
    !existsSync(join(chartDir, "dist/index.js")) ||
    !existsSync(join(viewerDir, "dist/browser/spinxd-viewer.js"))
  ) {
    throw new Error("Run npm run build before test:pack");
  }

  const browserDir = join(viewerDir, "dist/browser");
  const browserFiles = readdirSync(browserDir);
  const unexpectedBrowserFiles = browserFiles.filter(
    (file) => file !== "spinxd-viewer.js" && file !== "spinxd-viewer.js.map",
  );
  if (unexpectedBrowserFiles.length > 0) {
    throw new Error(
      `browser bundle must stay single-file, found: ${unexpectedBrowserFiles.join(", ")}`,
    );
  }
  const browserBundle = readFileSync(join(browserDir, "spinxd-viewer.js"), "utf8");
  if (
    !browserBundle.includes("new Worker") ||
    !browserBundle.includes("text/javascript;charset=utf-8")
  ) {
    throw new Error("browser bundle is missing the inline loudness worker");
  }
  if (browserBundle.includes("loudness.worker-")) {
    throw new Error("browser bundle references an external loudness worker asset");
  }

  const tarballDir = join(tempDir, "tarballs");
  mkdirSync(tarballDir);
  const chartPack = packWorkspace(chartDir, tarballDir);
  const viewerPack = packWorkspace(viewerDir, tarballDir);
  requireFiles("chart", chartPack, [
    "package.json",
    "README.md",
    "LICENSE",
    "dist/index.js",
    "dist/index.d.ts",
    "dist/srtb/index.js",
    "dist/timeline/index.js",
  ]);
  requireFiles("viewer", viewerPack, [
    "package.json",
    "README.md",
    "LICENSE",
    "dist/index.js",
    "dist/index.d.ts",
    "dist/element.js",
    "dist/element.d.ts",
    "dist/browser.js",
    "dist/browser.d.ts",
    "dist/browser/spinxd-viewer.js",
    "dist/THIRD-PARTY-NOTICES.md",
  ]);

  const plainDir = join(tempDir, "plain");
  mkdirSync(join(plainDir, "examples"), { recursive: true });
  writeFileSync(
    join(plainDir, "package.json"),
    JSON.stringify({ name: "spinxd-viewer-plain-smoke", private: true, type: "module" }),
  );
  cpSync(join(root, "examples/plain.html"), join(plainDir, "examples/plain.html"));
  cpSync(join(root, "examples/javascript.html"), join(plainDir, "examples/javascript.html"));
  cpSync(join(root, "examples/demo"), join(plainDir, "examples/demo"), { recursive: true });
  cpSync(
    join(root, "packages/chart/test/fixtures/srtb/format2-all-notes.srtb"),
    join(plainDir, "sample.srtb"),
  );

  runNpm(
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--no-package-lock",
      chartPack.path,
      viewerPack.path,
    ],
    plainDir,
  );

  writeFileSync(
    join(plainDir, "node-smoke.mjs"),
    [
      'import { readFileSync } from "node:fs";',
      "import {",
      "  CHART_PACKAGE_NAME,",
      "  readSrtb,",
      "  validateTimeline,",
      "  writeSrtb,",
      '} from "@telestolabs/spinxd-chart";',
      'import { VIEWER_PACKAGE_NAME, createViewer } from "@telestolabs/spinxd-viewer";',
      'import * as element from "@telestolabs/spinxd-viewer/element";',
      'if (CHART_PACKAGE_NAME !== "@telestolabs/spinxd-chart") throw new Error("chart name");',
      'if (VIEWER_PACKAGE_NAME !== "@telestolabs/spinxd-viewer") throw new Error("viewer name");',
      'if (typeof createViewer !== "function") throw new Error("createViewer missing");',
      'if (element.VIEWER_ELEMENT_TAG !== "spinxd-viewer") throw new Error("tag mismatch");',
      'if (typeof element.SpinXDViewerElement !== "function") throw new Error("element missing");',
      'if (typeof document !== "undefined") throw new Error("server DOM was touched");',
      'const timeline = readSrtb(readFileSync("sample.srtb", "utf8"));',
      'if (!validateTimeline(timeline).ok) throw new Error("invalid timeline");',
      "const output = writeSrtb(timeline);",
      "const roundTripped = readSrtb(output);",
      'if (roundTripped.metadata.title !== timeline.metadata.title) throw new Error("round trip");',
      'console.log("node smoke ok");',
    ].join("\n"),
  );
  const nodeOutput = runNode(["node-smoke.mjs"], plainDir);
  if (nodeOutput.trim() !== "node smoke ok") {
    throw new Error(`unexpected node smoke output: ${nodeOutput}`);
  }

  writeFileSync(
    join(plainDir, "types.ts"),
    [
      'import { readSrtb, type Timeline } from "@telestolabs/spinxd-chart";',
      "import {",
      "  createViewer,",
      "  type Viewer,",
      "  type ViewerOptions,",
      '} from "@telestolabs/spinxd-viewer";',
      'import { registerViewerElement } from "@telestolabs/spinxd-viewer/element";',
      "declare const container: HTMLElement;",
      "const options: ViewerOptions = { chart: readSrtb('{}'), audio: new ArrayBuffer(0) };",
      "const viewer: Viewer = createViewer(container, options);",
      "const timeline: Timeline | null = null;",
      "void timeline;",
      "void registerViewerElement();",
    ].join("\n"),
  );
  runNode(
    [
      tscBin,
      "--noEmit",
      "--strict",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      "--moduleResolution",
      "NodeNext",
      "--lib",
      "ES2022,DOM",
      "--skipLibCheck",
      "types.ts",
    ],
    plainDir,
  );

  await checkBrowserExamples(plainDir);

  const viteDir = join(tempDir, "vite-project");
  mkdirSync(viteDir);
  writeFileSync(
    join(viteDir, "package.json"),
    JSON.stringify({
      name: "spinxd-viewer-vite-smoke",
      private: true,
      type: "module",
      scripts: { build: "vite build" },
    }),
  );
  runNpm(
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--no-package-lock",
      chartPack.path,
      viewerPack.path,
      "vite@^8.4.4",
    ],
    viteDir,
  );
  writeFileSync(
    join(viteDir, "index.html"),
    '<!doctype html><html><body><div id="app"></div><script type="module" src="/main.js"></script></body></html>',
  );
  writeFileSync(
    join(viteDir, "main.js"),
    [
      'import { readSrtb } from "@telestolabs/spinxd-chart";',
      'import { createViewer } from "@telestolabs/spinxd-viewer";',
      'import "@telestolabs/spinxd-viewer/element";',
      'import "@telestolabs/spinxd-viewer/browser";',
      "globalThis.__spinxdSmoke = { readSrtb, createViewer };",
    ].join("\n"),
  );
  runNpm(["run", "build"], viteDir);
  const builtAssets = readdirSync(join(viteDir, "dist/assets"));
  if (!builtAssets.some((file) => file.endsWith(".js"))) {
    throw new Error("Vite smoke build produced no JavaScript asset");
  }

  console.log("pack smoke ok");
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
