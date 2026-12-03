import { describe, expect, it } from "vitest";
import { resolveLocale } from "@/i18n/config";
import en from "@/i18n/messages/en.json";
import ko from "@/i18n/messages/ko.json";

function keys(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? keys(value as Record<string, unknown>, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

describe("message catalogs", () => {
  it("ko and en define the same keys", () => {
    expect(keys(en).sort()).toEqual(keys(ko).sort());
  });
});

describe("resolveLocale", () => {
  it("prefers a valid cookie over Accept-Language", () => {
    expect(resolveLocale("en", "ko-KR,ko;q=0.9")).toBe("en");
  });
  it("ignores an invalid cookie", () => {
    expect(resolveLocale("fr", "en-US,en;q=0.9")).toBe("en");
  });
  it("falls back to the first supported Accept-Language entry", () => {
    expect(resolveLocale(undefined, "fr-FR,en;q=0.8")).toBe("en");
  });
  it("defaults to ko", () => {
    expect(resolveLocale(undefined, null)).toBe("ko");
    expect(resolveLocale(undefined, "fr-FR")).toBe("ko");
  });
});
