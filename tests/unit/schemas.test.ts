import { describe, expect, it } from "vitest";
import { contentNoSchema, devLoginSchema, updateProfileSchema } from "@/lib/schemas";

describe("updateProfileSchema", () => {
  it("accepts a nickname, a language, or both, and trims the nickname", () => {
    expect(updateProfileSchema.parse({ nickname: "  Alice  " })).toEqual({ nickname: "Alice" });
    expect(updateProfileSchema.parse({ preferredLanguage: "en" })).toEqual({ preferredLanguage: "en" });
    expect(updateProfileSchema.parse({ nickname: "a", preferredLanguage: "ko" })).toEqual({
      nickname: "a",
      preferredLanguage: "ko",
    });
  });

  it("accepts the 1 and 50 character nickname boundaries", () => {
    expect(updateProfileSchema.safeParse({ nickname: "a" }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ nickname: "가".repeat(50) }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ nickname: "가".repeat(51) }).success).toBe(false);
  });

  it("rejects empty, blank, control-character and non-string nicknames", () => {
    for (const nickname of ["", "   ", "a\u0000b", "line\nbreak", 5, null]) {
      expect(updateProfileSchema.safeParse({ nickname }).success).toBe(false);
    }
  });

  it("rejects an empty object and unsupported languages", () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
    expect(updateProfileSchema.safeParse({ preferredLanguage: "fr" }).success).toBe(false);
  });

  it("rejects fields a user must never set", () => {
    for (const extra of [{ id: "x" }, { status: "ACTIVE" }, { role: "admin" }, { userId: "x" }]) {
      expect(updateProfileSchema.safeParse({ nickname: "ok", ...extra }).success).toBe(false);
    }
  });
});

describe("devLoginSchema", () => {
  it("defaults the language to ko", () => {
    expect(devLoginSchema.parse({ nickname: "a" }).preferredLanguage).toBe("ko");
  });
});

describe("contentNoSchema", () => {
  it("accepts plain positive integers within the 32-bit range", () => {
    for (const ok of ["1", "42", "2147483647"]) expect(contentNoSchema.safeParse(ok).success, ok).toBe(true);
    expect(contentNoSchema.parse("42")).toBe(42);
  });
  it("rejects zero, padding, signs, decimals, exponents and overflow", () => {
    for (const bad of ["0", "01", "-1", "+1", "1.5", "1e3", " 1", "1 ", "2147483648", "99999999999", "", "abc"]) {
      expect(contentNoSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
});
