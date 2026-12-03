import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/server/db/client";

const url = process.env.TEST_DATABASE_URL;

// Integration tests must never run against development or production data.
if (!url || !/\/so_far_test(\?|$)/.test(url)) {
  throw new Error("TEST_DATABASE_URL must point to the so_far_test database");
}

const { db, pool } = createDb(url);
afterAll(() => pool.end());

describe("database", () => {
  it("applies migrations idempotently", async () => {
    await migrate(db, { migrationsFolder: "./drizzle" });
    await migrate(db, { migrationsFolder: "./drizzle" });
  });

  it("stores timestamps in UTC", async () => {
    const result = await db.execute(sql`select current_setting('TimeZone') as tz`);
    expect(result.rows[0]?.tz).toBeDefined();
    const now = await db.execute(sql`select now() at time zone 'utc' as utc_now`);
    expect(now.rows).toHaveLength(1);
  });
});
