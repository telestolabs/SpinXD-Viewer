import { describe, expect, it } from "vitest";

import { CHART_PACKAGE_NAME, TIMELINE_SCHEMA_VERSION } from "../src/index";

describe("chart package scaffold", () => {
  it("exports the package name and initial Timeline schema version", () => {
    expect(CHART_PACKAGE_NAME).toBe("@telestolabs/spinxd-chart");
    expect(TIMELINE_SCHEMA_VERSION).toBe(1);
  });
});
