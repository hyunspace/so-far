import { readFileSync } from "node:fs";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { createDb } from "../../src/server/db/client";

// Prepares the isolated test database: migrate, wipe, load the dev seed.
export default async function globalSetup() {
  process.loadEnvFile(".env.local");
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !/\/so_far_test(\?|$)/.test(url)) {
    throw new Error("TEST_DATABASE_URL must point to the so_far_test database");
  }
  const { db, pool } = createDb(url);
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.execute(sql`
    truncate table sessions, comment_likes, comments, user_contents,
      book_editions, books, contents, user_identities, users restart identity cascade
  `);
  await pool.query(readFileSync("scripts/seed-dev.sql", "utf8"));
  await pool.end();
}
