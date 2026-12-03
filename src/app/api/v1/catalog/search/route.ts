import { handleCatalogSearch } from "@/server/catalog/handlers";
import { getDb } from "@/server/db";

export async function GET(request: Request) {
  return handleCatalogSearch(request, getDb());
}
