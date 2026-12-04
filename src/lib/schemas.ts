import { z } from "zod";

// Request schemas shared by API handlers. Every object is strict so unknown
// fields (id, status, role, ...) are rejected instead of silently ignored.

export const nicknameSchema = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .refine((value) => !/\p{Cc}/u.test(value), "control characters not allowed");

export const languageSchema = z.enum(["ko", "en"]);

export const updateProfileSchema = z
  .object({
    nickname: nicknameSchema.optional(),
    preferredLanguage: languageSchema.optional(),
  })
  .strict()
  .refine(
    (value) => value.nickname !== undefined || value.preferredLanguage !== undefined,
    "at least one field is required",
  );

export const devLoginSchema = z
  .object({
    nickname: nicknameSchema,
    preferredLanguage: languageSchema.default("ko"),
  })
  .strict();

export const catalogSearchSchema = z
  .object({ q: z.string().trim().min(1).max(100) })
  .strict();

// The client names a catalog item and where to put it; all book metadata is
// re-read from the provider on the server.
export const registerBookSchema = z
  .object({
    providerItemId: z.string().trim().min(1).max(200),
    target: z.discriminatedUnion("type", [
      z.object({ type: z.literal("NEW_WORK") }).strict(),
      z.object({ type: z.literal("EXISTING_WORK"), contentId: z.uuid() }).strict(),
    ]),
  })
  .strict();

export const bookIdSchema = z.uuid();

export const workSearchSchema = z
  .object({ q: z.string().trim().min(1).max(100) })
  .strict();

// Saved reading progress. PAGE mode accepts a page only: the server derives
// the percent, so a client-computed percent is never trusted. Unknown fields
// (userId, status, completedAt, ...) are rejected.
const editionId = z.uuid();
export const saveProgressSchema = z.union([
  z
    .object({
      editionId,
      completed: z.literal(true),
      progressType: z.enum(["PAGE", "PERCENT"]).optional(),
    })
    .strict(),
  z
    .object({
      editionId,
      progressType: z.literal("PAGE"),
      page: z.number(),
      completed: z.literal(false).optional(),
    })
    .strict(),
  z
    .object({
      editionId,
      progressType: z.literal("PERCENT"),
      percent: z.number(),
      completed: z.literal(false).optional(),
    })
    .strict(),
]);

export const contentIdSchema = z.uuid();

// Public work number used in URLs. Digits only, no sign/space/exponent, and
// within the 32-bit identity column.
export const contentNoSchema = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .transform(Number)
  .refine((n) => n <= 2_147_483_647);

export const listCommentsQuerySchema = z
  .object({
    cursor: z.string().min(1).max(512).optional(),
    fromPercent: z.coerce.number().int().min(0).max(100).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict()
  .refine((q) => q.cursor === undefined || q.fromPercent === undefined, {
    message: "cursor and fromPercent cannot be combined",
    path: ["cursor"],
  });

export const listRepliesQuerySchema = z
  .object({
    cursor: z.string().min(1).max(512).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
