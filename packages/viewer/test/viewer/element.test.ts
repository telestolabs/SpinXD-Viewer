import { afterEach, describe, expect, it, vi } from "vitest";

import {
  SpinXDViewerElement,
  VIEWER_ELEMENT_TAG,
  parseViewerDifficultyAttribute,
  parseViewerNormalizeLoudnessAttribute,
  registerViewerElement,
} from "../../src/element.js";

describe("viewer custom element helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("exposes the default tag and is safe to import without a DOM", () => {
    expect(VIEWER_ELEMENT_TAG).toBe("spinxd-viewer");
    expect(typeof SpinXDViewerElement).toBe("function");
  });

  it("parses difficulty attributes as slots, labels or null", () => {
    expect(parseViewerDifficultyAttribute("3")).toBe(3);
    expect(parseViewerDifficultyAttribute(" 0 ")).toBe(0);
    expect(parseViewerDifficultyAttribute("  Expert ")).toBe("Expert");
    expect(parseViewerDifficultyAttribute("remixd")).toBe("remixd");
    expect(parseViewerDifficultyAttribute("")).toBeNull();
    expect(parseViewerDifficultyAttribute("   ")).toBeNull();
    expect(parseViewerDifficultyAttribute(null)).toBeNull();
  });

  it("parses the normalize-loudness attribute with a true default", () => {
    expect(parseViewerNormalizeLoudnessAttribute(null)).toBe(true);
    expect(parseViewerNormalizeLoudnessAttribute("")).toBe(true);
    expect(parseViewerNormalizeLoudnessAttribute("true")).toBe(true);
    expect(parseViewerNormalizeLoudnessAttribute("1")).toBe(true);
    expect(parseViewerNormalizeLoudnessAttribute("false")).toBe(false);
    expect(parseViewerNormalizeLoudnessAttribute(" 0 ")).toBe(false);
    expect(parseViewerNormalizeLoudnessAttribute("OFF")).toBe(false);
    expect(parseViewerNormalizeLoudnessAttribute("no")).toBe(false);
  });

  it("reports missing custom element support clearly", () => {
    expect(() => registerViewerElement()).toThrow("Custom elements are not available");
  });

  it("registers the default constructor and derives classes for custom tags", () => {
    const define = vi.fn();
    const get = vi.fn(() => undefined);
    vi.stubGlobal("customElements", { get, define });

    expect(registerViewerElement()).toBe(SpinXDViewerElement);
    expect(define).toHaveBeenCalledWith("spinxd-viewer", SpinXDViewerElement);

    const custom = registerViewerElement("custom-preview");
    expect(custom).not.toBe(SpinXDViewerElement);
    expect(Object.getPrototypeOf(custom)).toBe(SpinXDViewerElement);
    expect(define).toHaveBeenLastCalledWith("custom-preview", custom);

    const existing = class ExistingElement {};
    const existingGet = vi.fn(() => existing);
    const existingDefine = vi.fn();
    vi.stubGlobal("customElements", { get: existingGet, define: existingDefine });
    expect(registerViewerElement("custom-preview")).toBe(existing);
    expect(existingDefine).not.toHaveBeenCalled();
  });
});
