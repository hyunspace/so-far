// Types and pure helpers for the comment feed. The shapes mirror the API's
// comment DTO; a hidden comment never carries a body, an image or an edition.

export type HiddenReason = "NO_PROGRESS" | "MODERATION" | "PARENT" | "PROGRESS";

interface CommentBase {
  id: string;
  parentId: string | null;
  percent: number;
  page: number | null;
  author: { nickname: string };
  createdAt: string;
  likeCount: number;
  replyCount: number;
}

export interface VisibleComment extends CommentBase {
  visibility: "VISIBLE";
  content: string | null;
  language: string | null;
  edition: { id: string; publisher: string | null; language: string; format: string };
}

export interface HiddenComment extends CommentBase {
  visibility: "HIDDEN";
  hiddenReason: HiddenReason;
  canReveal: boolean;
}

export type FeedComment = VisibleComment | HiddenComment;

export interface CommentPage {
  comments: FeedComment[];
  nextCursor: string | null;
  hasSavedProgress: boolean;
}

// Reveal state lives only in the browser (D-08): it is dropped on refresh and
// "hide again" just deletes the entry.
export type RevealState =
  | { kind: "LOADING" }
  | { kind: "ERROR" }
  | { kind: "MODERATED" }
  | { kind: "OPEN"; comment: VisibleComment };

// Appends a page while skipping ids already on screen, so a retried or
// overlapping request can never show a card twice.
export function appendUnique(current: FeedComment[], incoming: FeedComment[]): FeedComment[] {
  const seen = new Set(current.map((c) => c.id));
  return [...current, ...incoming.filter((c) => !seen.has(c.id))];
}

// Index of the first root comment that sits past the saved bookmark, where the
// "you've read this far" line goes. It is only a rough guide (a same-percent
// comment can be on either side); each card's own visibility is decided by the
// server. Returns `length` when every loaded comment is at or behind the
// bookmark, and null when there is no bookmark to draw.
export function dividerIndex(comments: FeedComment[], savedPercent: number | null): number | null {
  if (savedPercent === null) return null;
  const index = comments.findIndex((c) => c.percent > savedPercent);
  return index === -1 ? comments.length : index;
}

// "민음사 · p.82 · 42%" — parts without data are left out.
export function positionParts(comment: {
  percent: number;
  page: number | null;
  edition?: { publisher: string | null } | null;
}): { publisher: string | null; page: number | null; percent: number } {
  return {
    publisher: comment.edition?.publisher ?? null,
    page: comment.page,
    percent: comment.percent,
  };
}
