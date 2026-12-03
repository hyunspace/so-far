import { describe, expect, it } from "vitest";
import { fixtureCatalog } from "@/server/integrations/catalog/fixture";

const search = (q: string) =>
  fixtureCatalog.search(q, { signal: new AbortController().signal });

describe("fixture catalog provider", () => {
  it("finds by Korean title, English title and author, ignoring case", async () => {
    expect((await search("데미안")).map((i) => i.providerItemId)).toEqual([
      "demian-paper",
      "demian-paper-2",
    ]);
    expect((await search("demian")).map((i) => i.providerItemId)).toEqual(["demian-ebook"]);
    expect(await search("HESSE")).toHaveLength(3);
  });
  it("finds by ISBN-13 with hyphens and returns nothing for unknown queries", async () => {
    expect((await search("978-0-00-000001-9")).map((i) => i.providerItemId)).toEqual(["demian-paper"]);
    expect(await search("no such book")).toEqual([]);
  });
  it("includes an ebook without ISBN, pages or publisher", async () => {
    const [ebook] = await search("The Little Prince");
    expect(ebook).toMatchObject({ format: "EBOOK", isbn13: null, totalPages: null, publisher: null });
  });

  it("looks up one item by provider id", async () => {
    const signal = new AbortController().signal;
    expect(await fixtureCatalog.getItem("demian-ebook", { signal })).toMatchObject({ format: "EBOOK" });
    expect(await fixtureCatalog.getItem("missing", { signal })).toBeNull();
  });
});
