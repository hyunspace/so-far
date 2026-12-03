// Reading-progress rules shared by the progress API and the spoiler gate.
// Pure functions only: no I/O, so every boundary can be unit-tested.

export type ProgressType = "PAGE" | "PERCENT";
export type ReadingStatus = "READING" | "COMPLETED";

export interface ReaderProgress {
  editionId: string;
  status: ReadingStatus;
  currentPage: number | null;
  currentPercent: number;
}

// Position snapshot stored on a comment when it was written.
export interface CommentPosition {
  editionId: string;
  page: number | null;
  percent: number;
}

const isInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

export function percentFromPage(page: number, totalPages: number): number {
  return Math.floor((page * 100) / totalPages);
}

// True when the comment is ahead of what the reader has read, i.e. it would be
// a spoiler by progress alone. Moderation, deletion, parent and explicit
// reveal rules are layered on top of this by the visibility service.
export function isAheadOfReader(
  reader: ReaderProgress,
  comment: CommentPosition,
): boolean {
  // Completing a work only lifts the progress gate.
  if (reader.status === "COMPLETED") return false;

  // Same edition with page data on both sides: pages are the precise measure,
  // so 121p is ahead of 120p even when both round to the same percent.
  if (
    reader.editionId === comment.editionId &&
    reader.currentPage !== null &&
    comment.page !== null
  ) {
    return comment.page > reader.currentPage;
  }

  // Different edition, or no page on either side: compare integer percent.
  return comment.percent > reader.currentPercent;
}

export type ProgressInput =
  | { progressType: "PAGE"; page: number; totalPages: number | null }
  | { progressType: "PERCENT"; percent: number };

export type ProgressErrorCode =
  | "PROGRESS_INVALID_PERCENT"
  | "PROGRESS_INVALID_PAGE"
  | "PROGRESS_PAGE_MODE_UNAVAILABLE";

export type ProgressResult =
  | {
      ok: true;
      progressType: ProgressType;
      currentPage: number | null;
      currentPercent: number;
    }
  | { ok: false; code: ProgressErrorCode };

// Validates a progress value against its edition and derives the stored
// percent. Never trusts a client-supplied percent for PAGE mode.
export function resolveProgress(input: ProgressInput): ProgressResult {
  if (input.progressType === "PERCENT") {
    if (!isInteger(input.percent) || input.percent < 0 || input.percent > 100) {
      return { ok: false, code: "PROGRESS_INVALID_PERCENT" };
    }
    return {
      ok: true,
      progressType: "PERCENT",
      currentPage: null,
      currentPercent: input.percent,
    };
  }

  // An edition without a known page count can only be tracked by percent.
  if (!isInteger(input.totalPages) || input.totalPages <= 0) {
    return { ok: false, code: "PROGRESS_PAGE_MODE_UNAVAILABLE" };
  }
  if (!isInteger(input.page) || input.page < 0 || input.page > input.totalPages) {
    return { ok: false, code: "PROGRESS_INVALID_PAGE" };
  }
  return {
    ok: true,
    progressType: "PAGE",
    currentPage: input.page,
    currentPercent: percentFromPage(input.page, input.totalPages),
  };
}
