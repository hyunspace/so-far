// Thin boundary around external book search providers (e.g. Aladin).
// Providers return this shape; the rest of the app never sees raw responses.

export interface CatalogItem {
  provider: string;
  providerItemId: string;
  title: string;
  author: string;
  publisher: string | null;
  language: string;
  format: "PAPER" | "EBOOK" | "OTHER";
  isbn13: string | null;
  totalPages: number | null;
  coverImageUrl: string | null;
}

export interface CatalogProvider {
  id: string;
  search(query: string, options: { signal: AbortSignal }): Promise<CatalogItem[]>;
}
