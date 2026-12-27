import { describe, expect, it } from "vitest";

import { TIMELINE_SCHEMA_VERSION, VIEWER_PACKAGE_NAME } from "../src/index";

describe("viewer package scaffold", () => {
  it("links the shared chart package", () => {
    expect(VIEWER_PACKAGE_NAME).toBe("@telestolabs/spinxd-viewer");
    expect(TIMELINE_SCHEMA_VERSION).toBe(1);
  });
});
