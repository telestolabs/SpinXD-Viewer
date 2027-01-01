import { describe, expect, it } from "vitest";

import {
  difficultySelectorState,
  formatDifficultyLabel,
  formatViewerTime,
} from "../../src/controls.js";

describe("viewer controls helpers", () => {
  it("shows the difficulty selector whenever a difficulty exists", () => {
    expect(difficultySelectorState(0)).toEqual({ visible: false, disabled: true });
    expect(difficultySelectorState(1)).toEqual({ visible: true, disabled: true });
    expect(difficultySelectorState(4)).toEqual({ visible: true, disabled: false });
  });

  it("formats difficulty ratings only when present", () => {
    expect(formatDifficultyLabel({ slot: 3, type: 5, label: "Expert", rating: 27 })).toBe(
      "Expert (27)",
    );
    expect(formatDifficultyLabel({ slot: 5, type: 7, label: "RemiXD", rating: 0 })).toBe("RemiXD");
  });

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
