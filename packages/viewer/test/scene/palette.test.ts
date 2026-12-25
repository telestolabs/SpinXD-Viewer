import { describe, expect, it } from "vitest";

import { SCENE_BRAND_COLOR, SCENE_PALETTE } from "../../src/scene/palette.js";

describe("scene palette", () => {
  it("uses the brand colour for neutral accent glows", () => {
    expect(SCENE_PALETTE.brand).toBe(SCENE_BRAND_COLOR);
    expect(SCENE_PALETTE.track.neonRail).toBe(SCENE_BRAND_COLOR);
    expect(SCENE_PALETTE.track.flowAccent).toBe(SCENE_BRAND_COLOR);
    expect(SCENE_PALETTE.wheel.outerGlow).toBe(SCENE_BRAND_COLOR);
    expect(SCENE_PALETTE.sky.horizonGlow).toBe(SCENE_BRAND_COLOR);
  });
});
