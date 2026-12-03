import { and, eq } from "drizzle-orm";
import type { Database } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { userIdentities, users } from "../db/schema";

export type User = typeof users.$inferSelect;

// A login is identified only by the verified (issuer, subject) pair. The
// email address is never read here, so accounts are never merged by email.
export async function findUserByIdentity(
  db: Database,
  issuer: string,
  subject: string,
): Promise<User | null> {
  const [row] = await db
    .select({ user: users })
    .from(userIdentities)
    .innerJoin(users, eq(users.id, userIdentities.userId))
    .where(
      and(eq(userIdentities.issuer, issuer), eq(userIdentities.subject, subject)),
    );
  return row?.user ?? null;
}

export interface NewIdentityUser {
  issuer: string;
  subject: string;
  provider: string;
  nickname: string;
  preferredLanguage: "ko" | "en";
}

// Idempotent and safe under concurrent first logins: the user and identity are
// created in one transaction, and a lost race returns the winner's user.
export async function createUserWithIdentity(
  db: Database,
  input: NewIdentityUser,
): Promise<{ user: User; created: boolean }> {
  const existing = await findUserByIdentity(db, input.issuer, input.subject);
  if (existing) return { user: existing, created: false };

  try {
    const user = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          nickname: input.nickname,
          preferredLanguage: input.preferredLanguage,
        })
        .returning();
      await tx.insert(userIdentities).values({
        userId: created!.id,
        issuer: input.issuer,
        subject: input.subject,
        provider: input.provider,
      });
      return created!;
    });
    return { user, created: true };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const winner = await findUserByIdentity(db, input.issuer, input.subject);
      if (winner) return { user: winner, created: false };
    }
    throw error;
  }
}
