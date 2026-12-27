/// <reference types="node" />

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = resolve(packageDir, "../..");
const fixturesDir = resolve(packageDir, "test/fixtures/srtb");
const tscBin = join(repoDir, "node_modules/typescript/bin/tsc");

const runNpm = (args: string[], cwd: string): string => {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath) {
    return execFileSync(process.execPath, [npmExecPath, ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  }
  return execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", args, {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
};

describe("packed chart package", () => {
  it("installs in a fresh project with parser, writer, validators and types", () => {
    execFileSync(process.execPath, [tscBin, "-p", "tsconfig.build.json"], {
      cwd: packageDir,
      encoding: "utf8",
    });

    const tempDir = mkdtempSync(join(tmpdir(), "spinxd-chart-smoke-"));
    try {
      const freshDir = join(tempDir, "fresh");
      mkdirSync(freshDir);

      const packOutput = runNpm(["pack", "--json", "--pack-destination", tempDir], packageDir);
      const packed = JSON.parse(packOutput) as Array<{ filename: string }>;
      const tarballName = packed[0]?.filename;
      if (!tarballName) throw new Error("npm pack did not return a filename");
      const tarballPath = join(tempDir, tarballName);

      writeFileSync(
        join(freshDir, "package.json"),
        JSON.stringify({
          name: "spinxd-chart-smoke",
          private: true,
          type: "module",
        }),
      );
      runNpm(
        [
          "install",
          "--offline",
          "--ignore-scripts",
          "--no-audit",
          "--no-fund",
          "--no-package-lock",
          tarballPath,
        ],
        freshDir,
      );

      writeFileSync(
        join(freshDir, "sample.srtb"),
        readFileSync(join(fixturesDir, "format2-all-notes.srtb")),
      );

      writeFileSync(
        join(freshDir, "smoke.mjs"),
        [
          'import { readFileSync } from "node:fs";',
          'import { readSrtb, writeSrtb, validateTimeline } from "@telestolabs/spinxd-chart";',
          'const source = readFileSync("sample.srtb", "utf8");',
          "const timeline = readSrtb(source);",
          'if (!validateTimeline(timeline).ok) throw new Error("invalid timeline");',
          "const output = writeSrtb(timeline);",
          "const roundTripped = readSrtb(output);",
          'if (roundTripped.metadata.title !== timeline.metadata.title) throw new Error("title mismatch");',
          'if (roundTripped.difficulties.length !== timeline.difficulties.length) throw new Error("slot mismatch");',
          "for (let i = 0; i < timeline.difficulties.length; i += 1) {",
          '  if (roundTripped.difficulties[i].notes.length !== timeline.difficulties[i].notes.length) throw new Error("note mismatch");',
          "}",
          'console.log("smoke ok");',
        ].join("\n"),
      );
      const smokeOutput = execFileSync(process.execPath, ["smoke.mjs"], {
        cwd: freshDir,
        encoding: "utf8",
      });
      expect(smokeOutput.trim()).toBe("smoke ok");

      writeFileSync(
        join(freshDir, "types.ts"),
        [
          'import { readSrtb, writeSrtb, validateTimeline } from "@telestolabs/spinxd-chart";',
          "import type {",
          "  SrtbInput,",
          "  Timeline,",
          "  TimelineNote,",
          "  TimelineValidationResult,",
          '} from "@telestolabs/spinxd-chart";',
          "",
          'const input: SrtbInput = "{}";',
          "const timeline: Timeline = readSrtb(input);",
          "const output: string = writeSrtb(timeline);",
          "const validation: TimelineValidationResult = validateTimeline(timeline);",
          "const note: TimelineNote | undefined = timeline.difficulties[0]?.notes[0];",
          "void output; void validation; void note;",
        ].join("\n"),
      );
      execFileSync(
        process.execPath,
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
          "--skipLibCheck",
          "types.ts",
        ],
        { cwd: freshDir, encoding: "utf8" },
      );
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  }, 60_000);
});
