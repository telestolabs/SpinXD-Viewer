import { describe, expect, it } from "vitest";

import {
  BRAND_BASE_STYLES,
  BRAND_FONTS_CSS,
  BRAND_TOKENS_CSS,
  SPIN_FAN_MARKUP,
  SPIN_FAN_SVG,
  SPIN_SPARK_MARKUP,
  SPIN_SPARK_SVG,
  SPIN_TURN_MARKUP,
  SPIN_TURN_SVG,
} from "../src/brand";
import { TIMELINE_SCHEMA_VERSION, VIEWER_PACKAGE_NAME } from "../src/index";

describe("viewer package scaffold", () => {
  it("links the shared chart package", () => {
    expect(VIEWER_PACKAGE_NAME).toBe("@telestolabs/spinxd-viewer");
    expect(TIMELINE_SCHEMA_VERSION).toBe(1);
  });

  it("scopes Orbit brand tokens to the viewer root", () => {
    expect(BRAND_TOKENS_CSS).toContain(".spinxd-root {");
    expect(BRAND_TOKENS_CSS).toContain("--sx-color-ink-900: #090b14;");
    expect(BRAND_TOKENS_CSS).toContain("--sx-font-display:");
    expect(BRAND_TOKENS_CSS).not.toContain(":root");
  });

  it("inlines both Orbit fonts into the base styles", () => {
    expect(BRAND_FONTS_CSS.match(/data:font\/woff2;base64,/g)).toHaveLength(2);
    expect(BRAND_FONTS_CSS).not.toContain("./fonts/");
    expect(BRAND_FONTS_CSS).toContain('font-family: "Archivo"');
    expect(BRAND_FONTS_CSS).toContain('font-family: "Geist Mono"');
    expect(BRAND_BASE_STYLES).toContain(BRAND_FONTS_CSS);
    expect(BRAND_BASE_STYLES).toContain(BRAND_TOKENS_CSS);
  });

  it("exposes the brand spin shapes", () => {
    expect(SPIN_FAN_SVG).toContain("<svg");
    expect(SPIN_TURN_SVG).toContain("currentColor");
    expect(SPIN_SPARK_SVG).toContain("currentColor");
    expect(SPIN_FAN_MARKUP).not.toContain("<svg");
    expect(SPIN_FAN_MARKUP).not.toContain("<title");
    expect(SPIN_TURN_MARKUP).toContain("currentColor");
    expect(SPIN_TURN_MARKUP).not.toContain("<svg");
    expect(SPIN_SPARK_MARKUP).not.toContain("<title");
  });
});
