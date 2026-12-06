import { describe, expect, it } from "vitest";
import { appendUnique, dividerIndex, type FeedComment } from "@/lib/comment-feed";

const hidden = (id: string, percent: number): FeedComment => ({
  id,
  parentId: null,
  percent,
  page: null,
  author: { nickname: "a" },
  createdAt: "2026-12-01T00:00:00.000Z",
  likeCount: 0,
  replyCount: 0,
  visibility: "HIDDEN",
  hiddenReason: "PROGRESS",
  canReveal: true,
});

describe("appendUnique", () => {
  it("skips cards that are already on screen", () => {
    const merged = appendUnique([hidden("1", 10), hidden("2", 20)], [hidden("2", 20), hidden("3", 30)]);
    expect(merged.map((c) => c.id)).toEqual(["1", "2", "3"]);
  });
});

describe("dividerIndex", () => {
  const list = [hidden("1", 10), hidden("2", 40), hidden("3", 40), hidden("4", 70)];
  it("goes before the first comment past the bookmark", () => {
    expect(dividerIndex(list, 40)).toBe(3);
    expect(dividerIndex(list, 5)).toBe(0);
  });
  it("is at the end when every loaded comment is behind the bookmark", () => {
    expect(dividerIndex(list, 90)).toBe(4);
  });
  it("is absent without a saved bookmark", () => {
    expect(dividerIndex(list, null)).toBeNull();
  });
});
