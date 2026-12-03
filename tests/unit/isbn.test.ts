import { describe, expect, it } from "vitest";
import { isValidIsbn13, toIsbn13 } from "@/lib/isbn";

describe("isValidIsbn13", () => {
  it("accepts valid check digits and rejects wrong ones", () => {
    expect(isValidIsbn13("9780306406157")).toBe(true);
    expect(isValidIsbn13("9780000000019")).toBe(true);
    expect(isValidIsbn13("9780306406158")).toBe(false);
    expect(isValidIsbn13("978030640615")).toBe(false);
    expect(isValidIsbn13("97803064061570")).toBe(false);
    expect(isValidIsbn13("978030640615X")).toBe(false);
  });
});

describe("toIsbn13", () => {
  it("normalizes hyphens and spaces in ISBN-13", () => {
    expect(toIsbn13("978-0-306-40615-7")).toBe("9780306406157");
    expect(toIsbn13(" 978 0306 406157 ")).toBe("9780306406157");
  });
  it("converts a valid ISBN-10 to ISBN-13", () => {
    expect(toIsbn13("0306406152")).toBe("9780306406157");
    expect(toIsbn13("0-306-40615-2")).toBe("9780306406157");
  });
  it("handles an ISBN-10 whose check digit is X", () => {
    expect(toIsbn13("080442957X")).toBe("9780804429573");
    expect(toIsbn13("080442957x")).toBe("9780804429573");
  });
  it("rejects invalid check digits, lengths and text", () => {
    for (const bad of ["0306406153", "9780306406158", "12345", "", "데미안", "978030640615X", "030640615X"]) {
      expect(toIsbn13(bad)).toBeNull();
    }
  });
});
