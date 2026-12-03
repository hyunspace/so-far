import { describe, expect, it } from "vitest";
import {
  clampProgress,
  leafCount,
  maxValue,
  parseTypedProgress,
  percentOf,
  progressMode,
  swipeValue,
} from "@/lib/progress-ui";
import { pickTitle } from "@/lib/work-title";

describe("progressMode / maxValue", () => {
  it("uses pages only when the edition has a page count", () => {
    expect(progressMode(320)).toBe("PAGE");
    expect(progressMode(null)).toBe("PERCENT");
    expect(progressMode(0)).toBe("PERCENT");
    expect(maxValue("PAGE", 320)).toBe(320);
    expect(maxValue("PERCENT", null)).toBe(100);
  });
});

describe("clampProgress", () => {
  it("keeps whole numbers inside 0..max", () => {
    expect(clampProgress(-5, 320)).toBe(0);
    expect(clampProgress(999, 320)).toBe(320);
    expect(clampProgress(12.9, 320)).toBe(12);
    expect(clampProgress(Number.NaN, 320)).toBe(0);
    expect(clampProgress(Infinity, 100)).toBe(0);
  });
});

describe("percentOf", () => {
  it("derives percent from pages and passes percent through", () => {
    expect(percentOf("PAGE", 128, 320)).toBe(40);
    expect(percentOf("PAGE", 320, 320)).toBe(100);
    expect(percentOf("PERCENT", 70, null)).toBe(70);
  });
});

describe("parseTypedProgress", () => {
  it("accepts whole numbers and clamps them", () => {
    expect(parseTypedProgress("200", 320)).toBe(200);
    expect(parseTypedProgress("0", 320)).toBe(0);
    expect(parseTypedProgress("9999", 320)).toBe(320);
    expect(parseTypedProgress(" 42 ", 100)).toBe(42);
  });
  it("rejects empty, fractional, negative and non-numeric entries", () => {
    for (const text of ["", " ", "1.5", "-3", "abc", "1e3", "12a"]) {
      expect(parseTypedProgress(text, 320)).toBeNull();
    }
  });
});

describe("swipeValue", () => {
  it("moves forward when dragging left and backward when dragging right", () => {
    expect(swipeValue(100, -40, "PAGE", 320)).toBe(110);
    expect(swipeValue(100, 40, "PAGE", 320)).toBe(90);
    expect(swipeValue(50, -80, "PERCENT", 100)).toBe(60);
  });
  it("never leaves the valid range", () => {
    expect(swipeValue(5, 400, "PAGE", 320)).toBe(0);
    expect(swipeValue(315, -400, "PAGE", 320)).toBe(320);
  });
  it("is unchanged by a zero drag", () => {
    expect(swipeValue(77, 0, "PAGE", 320)).toBe(77);
  });
});

describe("leafCount", () => {
  it("flips nothing for no change and at least one leaf otherwise", () => {
    expect(leafCount(0, "PAGE")).toBe(0);
    expect(leafCount(1, "PAGE")).toBe(1);
    expect(leafCount(-1, "PERCENT")).toBe(1);
  });
  it("flips more leaves for bigger jumps, capped at seven", () => {
    expect(leafCount(16, "PAGE")).toBe(2);
    expect(leafCount(9, "PERCENT")).toBe(3);
    expect(leafCount(5000, "PAGE")).toBe(7);
    expect(leafCount(-5000, "PERCENT")).toBe(7);
  });
});

describe("pickTitle", () => {
  const title = { ko: "데미안", en: "Demian", original: null };
  it("prefers the reader's language and falls back to the other titles", () => {
    expect(pickTitle(title, "ko")).toBe("데미안");
    expect(pickTitle(title, "en")).toBe("Demian");
    expect(pickTitle({ ko: null, en: "Demian", original: null }, "ko")).toBe("Demian");
    expect(pickTitle({ ko: "데미안", en: null, original: "Demian" }, "en")).toBe("Demian");
    expect(pickTitle({ ko: null, en: null, original: null }, "ko")).toBe("");
  });
});
