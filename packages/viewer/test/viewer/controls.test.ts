import { describe, expect, it } from "vitest";

import { formatViewerTime } from "../../src/controls.js";

describe("viewer controls helpers", () => {
  it("formats times as m:ss", () => {
    expect(formatViewerTime(0)).toBe("0:00");
    expect(formatViewerTime(5.9)).toBe("0:05");
    expect(formatViewerTime(65)).toBe("1:05");
    expect(formatViewerTime(20.9999)).toBe("0:21");
    expect(formatViewerTime(3599)).toBe("59:59");
    expect(formatViewerTime(-4)).toBe("0:00");
    expect(formatViewerTime(Number.NaN)).toBe("0:00");
  });
});
