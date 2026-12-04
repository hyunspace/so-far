// Comment visibility, decided on the server. Layers the moderation, parent and
// missing-progress rules over the pure progress gate in `progress.ts`.
// Pure functions only so every combination can be unit-tested.

import { isAheadOfReader, type CommentPosition, type ReaderProgress } from "./progress";

export type ModerationStatus = "NORMAL" | "FLAGGED" | "UNDER_REVIEW" | "HIDDEN";

export type HiddenReason =
  | "NO_PROGRESS" // the reader has not saved a bookmark yet
  | "MODERATION" // hidden by operators (under review or hidden)
  | "PARENT" // the parent comment is not readable, so replies start hidden
  | "PROGRESS"; // the comment is ahead of the reader's saved progress

export type Visibility =
  | { kind: "VISIBLE" }
  | { kind: "HIDDEN"; reason: HiddenReason; canReveal: boolean };

export interface VisibilityTarget extends CommentPosition {
  moderationStatus: ModerationStatus;
}

// A report alone (FLAGGED) keeps the comment readable; operator review or an
// operator decision hides it.
export function isModerated(status: ModerationStatus): boolean {
  return status === "UNDER_REVIEW" || status === "HIDDEN";
}

// `parent` is the parent's own visibility (root comments pass null). Depth is
// limited to one level, so a parent never has a parent of its own.
export function evaluateVisibility(
  reader: ReaderProgress | null,
  comment: VisibilityTarget,
  parent: VisibilityTarget | null = null,
): Visibility {
  // Operator hiding wins over everything. The reader may still press "reveal",
  // but the reveal response only confirms the status and never carries a body.
  if (isModerated(comment.moderationStatus)) {
    return { kind: "HIDDEN", reason: "MODERATION", canReveal: true };
  }
  if (!reader) return { kind: "HIDDEN", reason: "NO_PROGRESS", canReveal: false };

  // Replies start hidden while the parent is hidden, but each reply can still
  // be opened on its own (it keeps its own progress and moderation checks).
  if (parent && evaluateVisibility(reader, parent).kind === "HIDDEN") {
    return { kind: "HIDDEN", reason: "PARENT", canReveal: true };
  }
  if (isAheadOfReader(reader, comment)) {
    return { kind: "HIDDEN", reason: "PROGRESS", canReveal: true };
  }
  return { kind: "VISIBLE" };
}
