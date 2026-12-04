import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/client";
import { bookEditions } from "../db/schema";
import { findCandidateWorks, getContentNos, type WorkSummary } from "./books";
import type { CatalogItem, CatalogProvider } from "../integrations/catalog/types";

export type Registration =
  | { status: "REGISTERED"; contentId: string; contentNo: number; editionId: string }
  | { status: "NEW" };

export interface CatalogSearchResult extends CatalogItem {
  registration: Registration;
  // Registered works that may be the same work. Empty when already registered.
  candidates: WorkSummary[];
}

// Searches the provider and marks results that are already registered. A match
// is exact only: same ISBN-13, or same provider item id. Items that are not
// registered also get suggestions of possibly-same works to link to.
export async function searchCatalog(
  db: Database,
  provider: CatalogProvider,
  query: string,
  signal: AbortSignal,
): Promise<CatalogSearchResult[]> {
  const items = (await provider.search(query, { signal })).slice(0, 20);
  if (items.length === 0) return [];

  const isbns = items.flatMap((i) => (i.isbn13 ? [i.isbn13] : []));
  const sourceIds = items.map((i) => i.providerItemId);

  const [byIsbn, bySource] = await Promise.all([
    isbns.length
      ? db.select().from(bookEditions).where(inArray(bookEditions.isbn, isbns))
      : Promise.resolve([]),
    db
      .select()
      .from(bookEditions)
      .where(
        and(
          eq(bookEditions.sourceProvider, provider.id),
          inArray(bookEditions.sourceItemId, sourceIds),
        ),
      ),
  ]);

  const contentNos = await getContentNos(
    db,
    [...new Set([...byIsbn, ...bySource].map((e) => e.bookId))],
  );

  return Promise.all(
    items.map(async (item): Promise<CatalogSearchResult> => {
      const match =
        byIsbn.find((e) => item.isbn13 !== null && e.isbn === item.isbn13) ??
        bySource.find((e) => e.sourceItemId === item.providerItemId);
      if (match) {
        return {
          ...item,
          registration: {
            status: "REGISTERED",
            contentId: match.bookId,
            contentNo: contentNos.get(match.bookId)!,
            editionId: match.id,
          },
          candidates: [],
        };
      }
      return {
        ...item,
        registration: { status: "NEW" },
        candidates: await findCandidateWorks(db, item),
      };
    }),
  );
}
