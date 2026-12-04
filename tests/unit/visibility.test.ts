import { describe, expect, it } from "vitest";
import type { ReaderProgress } from "@/lib/progress";
import { evaluateVisibility, isModerated, type VisibilityTarget } from "@/lib/visibility";

const reader = (o: Partial<ReaderProgress> = {}): ReaderProgress => ({
  editionId: "A",
  status: "READING",
  currentPage: null,
  currentPercent: 40,
  ...o,
});
const target = (o: Partial<VisibilityTarget> = {}): VisibilityTarget => ({
  editionId: "A",
  page: null,
  percent: 40,
  moderationStatus: "NORMAL",
  ...o,
});

describe("evaluateVisibility", () => {
  it("shows a comment at or before the reader's progress", () => {
    expect(evaluateVisibility(reader(), target({ percent: 40 }))).toEqual({ kind: "VISIBLE" });
    expect(evaluateVisibility(reader(), target({ percent: 41 }))).toEqual({
      kind: "HIDDEN", reason: "PROGRESS", canReveal: true,
    });
  });

  it("hides everything and blocks reveal until a bookmark is saved", () => {
    expect(evaluateVisibility(null, target({ percent: 0 }))).toEqual({
      kind: "HIDDEN", reason: "NO_PROGRESS", canReveal: false,
    });
  });

  it("keeps FLAGGED readable but hides UNDER_REVIEW and HIDDEN as moderation", () => {
    expect(isModerated("FLAGGED")).toBe(false);
    expect(evaluateVisibility(reader(), target({ moderationStatus: "FLAGGED" })).kind).toBe("VISIBLE");
    for (const moderationStatus of ["UNDER_REVIEW", "HIDDEN"] as const) {
      expect(evaluateVisibility(reader(), target({ moderationStatus }))).toEqual({
        kind: "HIDDEN", reason: "MODERATION", canReveal: true,
      });
    }
  });

  it("reports moderation even for a reader who has finished the book", () => {
    const done = reader({ status: "COMPLETED", currentPercent: 100 });
    expect(evaluateVisibility(done, target({ moderationStatus: "HIDDEN" })).kind).toBe("HIDDEN");
    expect(evaluateVisibility(done, target({ percent: 90 })).kind).toBe("VISIBLE");
  });

  it("starts replies hidden while the parent is hidden by progress, moderation or both", () => {
    const reply = target({ percent: 30 });
    expect(evaluateVisibility(reader(), reply, target({ percent: 60 }))).toEqual({
      kind: "HIDDEN", reason: "PARENT", canReveal: true,
    });
    expect(
      evaluateVisibility(reader(), reply, target({ percent: 20, moderationStatus: "HIDDEN" })),
    ).toEqual({ kind: "HIDDEN", reason: "PARENT", canReveal: true });
  });

  it("shows a safe reply under a readable parent and a spoiler reply under one", () => {
    expect(evaluateVisibility(reader(), target({ percent: 30 }), target({ percent: 20 }))).toEqual({
      kind: "VISIBLE",
    });
    expect(evaluateVisibility(reader(), target({ percent: 50 }), target({ percent: 20 }))).toEqual({
      kind: "HIDDEN", reason: "PROGRESS", canReveal: true,
    });
  });

  it("lets a reply's own moderation win over a readable parent", () => {
    expect(
      evaluateVisibility(reader(), target({ moderationStatus: "HIDDEN" }), target()).kind,
    ).toBe("HIDDEN");
  });
});
