import { describe, expect, it } from "vitest";
import {
  isAheadOfReader,
  percentFromPage,
  resolveProgress,
  type CommentPosition,
  type ReaderProgress,
} from "@/lib/progress";

const reader = (overrides: Partial<ReaderProgress> = {}): ReaderProgress => ({
  editionId: "A",
  status: "READING",
  currentPage: null,
  currentPercent: 40,
  ...overrides,
});
const comment = (overrides: Partial<CommentPosition> = {}): CommentPosition => ({
  editionId: "A",
  page: null,
  percent: 40,
  ...overrides,
});

describe("isAheadOfReader: percent comparison", () => {
  it("shows 40% and hides 41% for a reader at 40%", () => {
    expect(isAheadOfReader(reader(), comment({ percent: 40 }))).toBe(false);
    expect(isAheadOfReader(reader(), comment({ percent: 41 }))).toBe(true);
    expect(isAheadOfReader(reader(), comment({ percent: 39 }))).toBe(false);
  });

  it("handles the 0 and 100 boundaries", () => {
    const atStart = reader({ currentPercent: 0 });
    expect(isAheadOfReader(atStart, comment({ percent: 0 }))).toBe(false);
    expect(isAheadOfReader(atStart, comment({ percent: 1 }))).toBe(true);

    const atEnd = reader({ currentPercent: 100 });
    expect(isAheadOfReader(atEnd, comment({ percent: 100 }))).toBe(false);
  });

  it("compares percent across different editions, ignoring pages", () => {
    const r = reader({ currentPage: 128 });
    expect(isAheadOfReader(r, comment({ editionId: "B", percent: 40, page: 999 }))).toBe(false);
    expect(isAheadOfReader(r, comment({ editionId: "B", percent: 41, page: 1 }))).toBe(true);
  });

  it("falls back to percent when either side has no page", () => {
    expect(isAheadOfReader(reader({ currentPage: 128 }), comment({ page: null, percent: 41 }))).toBe(true);
    expect(isAheadOfReader(reader({ currentPage: null }), comment({ page: 500, percent: 40 }))).toBe(false);
  });
});

describe("isAheadOfReader: same edition prefers pages", () => {
  // 120 and 121 of a 300-page book are both 40%.
  const r = reader({ currentPage: 120, currentPercent: 40 });

  it("hides 121p and shows 120p at the same 40%", () => {
    expect(isAheadOfReader(r, comment({ page: 121, percent: 40 }))).toBe(true);
    expect(isAheadOfReader(r, comment({ page: 120, percent: 40 }))).toBe(false);
    expect(isAheadOfReader(r, comment({ page: 119, percent: 39 }))).toBe(false);
  });
});

describe("isAheadOfReader: completion", () => {
  it("shows everything to a reader who completed the work", () => {
    const done = reader({ status: "COMPLETED", currentPercent: 100 });
    expect(isAheadOfReader(done, comment({ percent: 100 }))).toBe(false);
    expect(isAheadOfReader(done, comment({ percent: 100, page: 999 }))).toBe(false);
  });

  it("restores the gate when completion is cancelled with a lower progress", () => {
    const cancelled = reader({ status: "READING", currentPercent: 80 });
    expect(isAheadOfReader(cancelled, comment({ percent: 90 }))).toBe(true);
    expect(isAheadOfReader(cancelled, comment({ percent: 80 }))).toBe(false);
  });
});

describe("percentFromPage", () => {
  it("floors the page ratio", () => {
    expect(percentFromPage(128, 320)).toBe(40);
    expect(percentFromPage(120, 300)).toBe(40);
    expect(percentFromPage(121, 300)).toBe(40);
    expect(percentFromPage(319, 320)).toBe(99);
  });
  it("reaches 100 only on the last page", () => {
    expect(percentFromPage(320, 320)).toBe(100);
    expect(percentFromPage(0, 320)).toBe(0);
  });
});

describe("resolveProgress", () => {
  it("derives percent from a valid page and ignores any client percent", () => {
    expect(resolveProgress({ progressType: "PAGE", page: 128, totalPages: 320 })).toEqual({
      ok: true,
      progressType: "PAGE",
      currentPage: 128,
      currentPercent: 40,
    });
  });

  it("accepts page 0 and the final page", () => {
    expect(resolveProgress({ progressType: "PAGE", page: 0, totalPages: 320 })).toMatchObject({
      ok: true,
      currentPercent: 0,
    });
    expect(resolveProgress({ progressType: "PAGE", page: 320, totalPages: 320 })).toMatchObject({
      ok: true,
      currentPercent: 100,
    });
  });

  it("rejects out-of-range, negative, fractional and non-numeric pages", () => {
    for (const page of [321, -1, 1.5, Number.NaN, Infinity]) {
      expect(resolveProgress({ progressType: "PAGE", page, totalPages: 320 })).toEqual({
        ok: false,
        code: "PROGRESS_INVALID_PAGE",
      });
    }
  });

  it("refuses page mode when the edition has no known page count", () => {
    for (const totalPages of [null, 0, -5]) {
      expect(resolveProgress({ progressType: "PAGE", page: 10, totalPages })).toEqual({
        ok: false,
        code: "PROGRESS_PAGE_MODE_UNAVAILABLE",
      });
    }
  });

  it("accepts integer percent from 0 to 100 and stores no page", () => {
    for (const percent of [0, 1, 99, 100]) {
      expect(resolveProgress({ progressType: "PERCENT", percent })).toEqual({
        ok: true,
        progressType: "PERCENT",
        currentPage: null,
        currentPercent: percent,
      });
    }
  });

  it("rejects out-of-range, fractional and non-numeric percent", () => {
    for (const percent of [-1, 101, 40.5, Number.NaN]) {
      expect(resolveProgress({ progressType: "PERCENT", percent })).toEqual({
        ok: false,
        code: "PROGRESS_INVALID_PERCENT",
      });
    }
  });
});
