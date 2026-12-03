import { assertDevMockAllowed } from "../../auth/env";
import { fixtureCatalog } from "./fixture";
import type { CatalogProvider } from "./types";

// No real provider is configured yet (contract, cost and storage terms are
// unconfirmed). Until one is, the fixture is the only provider and, like every
// dev mock, it refuses to run in production.
export function getCatalogProvider(): CatalogProvider {
  assertDevMockAllowed();
  return fixtureCatalog;
}
