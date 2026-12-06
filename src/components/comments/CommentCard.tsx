"use client";

import { useLocale, useTranslations } from "next-intl";
import { positionParts, type FeedComment, type RevealState } from "@/lib/comment-feed";

interface Props {
  comment: FeedComment;
  reveal: RevealState | undefined;
  onReveal: (id: string) => void;
  onHide: (id: string) => void;
  isReply?: boolean;
}

const HIDDEN_KEY = {
  PROGRESS: "hiddenProgress",
  PARENT: "hiddenParent",
  MODERATION: "hiddenModeration",
  NO_PROGRESS: "hiddenNoProgress",
} as const;

export function CommentCard({ comment, reveal, onReveal, onHide, isReply = false }: Props) {
  const t = useTranslations("Feed");
  const locale = useLocale();

  // A comment the server opened for us, or one we opened with "reveal".
  const opened = comment.visibility === "VISIBLE" ? comment : reveal?.kind === "OPEN" ? reveal.comment : null;
  const wasRevealed = comment.visibility === "HIDDEN" && reveal?.kind === "OPEN";

  const parts = positionParts(opened ?? comment);
  const position = [
    parts.publisher,
    parts.page !== null ? t("page", { page: parts.page }) : null,
    t("percent", { percent: parts.percent }),
  ]
    .filter(Boolean)
    .join(" · ");
  const when = new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(comment.createdAt));

  return (
    <article
      aria-label={t("commentLabel", { nickname: comment.author.nickname })}
      className={`border-b border-line py-4 ${isReply ? "ml-5 border-l pl-4" : ""}`}
    >
      <header className="flex flex-wrap items-baseline gap-x-2 text-[12px] text-muted">
        <strong className="text-[13px] font-semibold text-ink">{comment.author.nickname}</strong>
        <span>{position}</span>
        <time dateTime={comment.createdAt}>{when}</time>
      </header>

      {opened ? (
        <>
          <p className="mt-2 whitespace-pre-wrap break-words text-[14px] leading-relaxed">{opened.content}</p>
          {wasRevealed && (
            <button
              type="button"
              onClick={() => onHide(comment.id)}
              className="mt-2 min-h-11 text-[12px] text-green-text underline underline-offset-2"
            >
              {t("hide")}
            </button>
          )}
        </>
      ) : (
        <HiddenBody comment={comment as Extract<FeedComment, { visibility: "HIDDEN" }>} reveal={reveal} onReveal={onReveal} />
      )}
    </article>
  );
}

function HiddenBody({
  comment,
  reveal,
  onReveal,
}: {
  comment: Extract<FeedComment, { visibility: "HIDDEN" }>;
  reveal: RevealState | undefined;
  onReveal: (id: string) => void;
}) {
  const t = useTranslations("Feed");
  const moderated = reveal?.kind === "MODERATED";
  const loading = reveal?.kind === "LOADING";

  // Same height for every hidden card keeps the scroll position steady when a
  // card is opened and hidden again.
  return (
    <div className="mt-2 flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-md bg-outer/60 px-3 py-2">
      <p className="text-[13px] text-muted">
        {moderated ? t("moderated") : t(HIDDEN_KEY[comment.hiddenReason])}
      </p>
      {comment.canReveal && !moderated && (
        <button
          type="button"
          disabled={loading}
          onClick={() => onReveal(comment.id)}
          className="min-h-11 text-[13px] font-medium text-green-text underline underline-offset-2 disabled:opacity-60"
        >
          {loading ? t("revealing") : t("reveal")}
        </button>
      )}
      {reveal?.kind === "ERROR" && (
        <p role="alert" className="text-[12px] text-[#a14a3c]">
          {t("revealFailed")}
        </p>
      )}
    </div>
  );
}
