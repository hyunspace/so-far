import { describe, expect, it } from "vitest";
import { authorKey, isAuthorMatch, isTitleMatch, normalizeTitle } from "@/lib/matching";

describe("normalizeTitle", () => {
  it("ignores case, spacing and punctuation", () => {
    expect(normalizeTitle("The Little Prince!")).toBe("thelittleprince");
    expect(normalizeTitle("데미안 (개정판)")).toBe("데미안개정판");
  });
});

describe("isTitleMatch", () => {
  it("matches equal titles regardless of case and punctuation", () => {
    expect(isTitleMatch("Demian", "demian")).toBe(true);
    expect(isTitleMatch("Demian!", "DEMIAN")).toBe(true);
  });
  it("matches when one title contains the other", () => {
    expect(isTitleMatch("데미안", "데미안 (개정판)")).toBe(true);
    expect(isTitleMatch("The Little Prince", "little prince")).toBe(true);
  });
  it("does not match unrelated titles", () => {
    expect(isTitleMatch("데미안", "어린 왕자")).toBe(false);
    expect(isTitleMatch("Demian", "Siddhartha")).toBe(false);
  });
  it("does not match on a short fragment contained by chance", () => {
    expect(isTitleMatch("a", "alice in wonderland")).toBe(false);
    expect(isTitleMatch("ab", "abc")).toBe(false);
    expect(isTitleMatch("나", "나의 라임 오렌지 나무")).toBe(false);
  });
  it("still matches equal short titles and never matches empty ones", () => {
    expect(isTitleMatch("Ab", "ab")).toBe(true);
    expect(isTitleMatch("", "")).toBe(false);
    expect(isTitleMatch("!!!", "???")).toBe(false);
  });
});

describe("isAuthorMatch", () => {
  it("ignores name order, case and punctuation", () => {
    expect(isAuthorMatch("Hermann Hesse", "Hesse, Hermann")).toBe(true);
    expect(isAuthorMatch("hermann  hesse", "HERMANN HESSE")).toBe(true);
    expect(authorKey("Hesse, Hermann")).toBe("hermann hesse");
  });
  it("does not match different people or names in another script", () => {
    expect(isAuthorMatch("Hermann Hesse", "Thomas Mann")).toBe(false);
    expect(isAuthorMatch("Hermann Hesse", "헤르만 헤세")).toBe(false);
    expect(isAuthorMatch("Hermann", "Hermann Hesse")).toBe(false);
  });
  it("never matches an empty author, not even another empty one", () => {
    expect(isAuthorMatch("", "")).toBe(false);
    expect(isAuthorMatch("  ", "Hermann Hesse")).toBe(false);
    expect(isAuthorMatch("---", "---")).toBe(false);
  });
});
