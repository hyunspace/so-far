import { toIsbn13 } from "@/lib/isbn";
import type { CatalogItem, CatalogProvider } from "./types";

// Development and test data only. ISBNs are fabricated (valid check digits)
// and publishers are placeholders; nothing here comes from a real provider.
const ITEMS: CatalogItem[] = [
  {
    provider: "fixture",
    providerItemId: "demian-paper",
    title: "데미안",
    author: "Hermann Hesse",
    publisher: "개발용 출판사",
    language: "ko",
    format: "PAPER",
    isbn13: "9780000000019",
    totalPages: 320,
    coverImageUrl: null,
  },
  {
    provider: "fixture",
    providerItemId: "demian-ebook",
    title: "Demian",
    author: "Hermann Hesse",
    publisher: null,
    language: "en",
    format: "EBOOK",
    isbn13: null,
    totalPages: null,
    coverImageUrl: null,
  },
  {
    provider: "fixture",
    providerItemId: "demian-paper-2",
    title: "데미안 (개정판)",
    author: "Hermann Hesse",
    publisher: "다른 개발용 출판사",
    language: "ko",
    format: "PAPER",
    isbn13: "9780000000026",
    totalPages: 296,
    coverImageUrl: null,
  },
  {
    provider: "fixture",
    providerItemId: "little-prince-paper",
    title: "어린 왕자",
    author: "Antoine de Saint-Exupéry",
    publisher: "개발용 출판사",
    language: "ko",
    format: "PAPER",
    isbn13: "9780000000033",
    totalPages: 144,
    coverImageUrl: null,
  },
  {
    provider: "fixture",
    providerItemId: "little-prince-ebook",
    title: "The Little Prince",
    author: "Antoine de Saint-Exupéry",
    publisher: null,
    language: "en",
    format: "EBOOK",
    isbn13: null,
    totalPages: null,
    coverImageUrl: null,
  },
];

export const fixtureCatalog: CatalogProvider = {
  id: "fixture",
  async getItem(providerItemId) {
    return ITEMS.find((item) => item.providerItemId === providerItemId) ?? null;
  },
  async search(query) {
    const isbn = toIsbn13(query);
    const needle = query.trim().toLowerCase();
    return ITEMS.filter((item) =>
      isbn
        ? item.isbn13 === isbn
        : [item.title, item.author, item.publisher ?? ""].some((field) =>
            field.toLowerCase().includes(needle),
          ),
    );
  },
};
