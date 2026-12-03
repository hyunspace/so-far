import { createDb, type Database } from "./client";

// One pool per server process; the global survives dev hot reloads.
const globalForDb = globalThis as unknown as { soFarDb?: Database };

export function getDb(): Database {
  if (!globalForDb.soFarDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForDb.soFarDb = createDb(url).db;
  }
  return globalForDb.soFarDb;
}
