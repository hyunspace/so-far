"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  appendUnique,
  dividerIndex,
  type CommentPage,
  type FeedComment,
  type RevealState,
  type VisibleComment,
} from "@/lib/comment-feed";
import { CommentCard } from "./CommentCard";

interface Props {
  contentNo: number;
  // Integer percent of the saved bookmark; null when none is saved yet.
  savedPercent: number | null;
}

type Phase = "loading" | "idle" | "error" | "end";

async function fetchPage(url: string, signal: AbortSignal): Promise<CommentPage> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as CommentPage;
}

// A paged list that appends one page at a time. Later pages are requested with
// the cursor the server handed out, never by guessing an offset.
function usePagedComments(baseUrl: string, autoStart: boolean) {
  const [items, setItems] = useState<FeedComment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>(autoStart ? "loading" : "idle");
  const [hasSavedProgress, setHasSavedProgress] = useState(true);
  const busy = useRef(false);
  const alive = useRef(new AbortController());

  useEffect(() => {
    const controller = new AbortController();
    alive.current = controller;
    return () => {
      controller.abort();
      busy.current = false;
    };
  }, []);

  const load = useCallback(
    async (after: string | null) => {
      if (busy.current) return;
      busy.current = true;
      setPhase("loading");
      const signal = alive.current.signal;
      try {
        const url = after ? `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(after)}` : baseUrl;
        const page = await fetchPage(url, signal);
        if (signal.aborted) return;
        setItems((current) => appendUnique(current, page.comments));
        setCursor(page.nextCursor);
        setHasSavedProgress(page.hasSavedProgress);
        setPhase(page.nextCursor ? "idle" : "end");
      } catch {
        if (!signal.aborted) setPhase("error");
      } finally {
        if (!signal.aborted) busy.current = false;
      }
    },
    [baseUrl],
  );

  useEffect(() => {
    if (autoStart) void load(null);
  }, [autoStart, load]);

  return { items, cursor, phase, hasSavedProgress, load };
}

export function CommentFeed({ contentNo, savedPercent }: Props) {
  const t = useTranslations("Feed");
  const feed = usePagedComments(`/api/v1/contents/${contentNo}/comments`, true);
  const [reveals, setReveals] = useState<Record<string, RevealState>>({});

  const setReveal = (id: string, state: RevealState | null) =>
    setReveals((current) => {
      const next = { ...current };
      if (state) next[id] = state;
      else delete next[id];
      return next;
    });

  async function reveal(id: string) {
    setReveal(id, { kind: "LOADING" });
    try {
      const res = await fetch(`/api/v1/comments/${id}/reveal`, { method: "POST" });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as
        | { status: "MODERATED"; id: string }
        | { status: "REVEALED"; comment: VisibleComment };
      setReveal(id, body.status === "MODERATED" ? { kind: "MODERATED" } : { kind: "OPEN", comment: body.comment });
    } catch {
      setReveal(id, { kind: "ERROR" });
    }
  }

  // Hiding again only forgets the body in this browser; there is no server call.
  const hide = (id: string) => setReveal(id, null);

  // Request the next page when the sentinel scrolls into view.
  const sentinel = useRef<HTMLDivElement>(null);
  const { phase, cursor, load } = feed;
  useEffect(() => {
    const node = sentinel.current;
    if (!node || phase !== "idle" || !cursor || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void load(cursor);
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [phase, cursor, load]);

  const divider = dividerIndex(feed.items, savedPercent);
  const showDividerAtEnd = phase === "end";

  return (
    <section aria-label={t("feedLabel")} className="px-6">
      <h2 className="mb-1 text-[15px] font-bold">{t("heading")}</h2>
      {!feed.hasSavedProgress && phase !== "loading" && (
        <p className="mb-2 text-[13px] text-muted">{t("noProgress")}</p>
      )}

      {feed.items.map((comment, index) => (
        <Fragment key={comment.id}>
          {divider === index && <Divider />}
          <CommentCard comment={comment} reveal={reveals[comment.id]} onReveal={reveal} onHide={hide} />
          {comment.replyCount > 0 && (
            <Replies parent={comment} reveals={reveals} onReveal={reveal} onHide={hide} />
          )}
        </Fragment>
      ))}
      {divider === feed.items.length && showDividerAtEnd && feed.items.length > 0 && <Divider />}

      {phase === "idle" && <div ref={sentinel} aria-hidden="true" className="h-px" />}
      {phase === "loading" && (
        <p role="status" className="py-4 text-center text-[13px] text-muted">
          {t("loading")}
        </p>
      )}
      {phase === "error" && (
        <div role="alert" className="py-4 text-center text-[13px] text-muted">
          <p>{t("loadFailed")}</p>
          <button
            type="button"
            onClick={() => void load(feed.cursor)}
            className="mt-1 min-h-11 text-green-text underline underline-offset-2"
          >
            {t("retry")}
          </button>
        </div>
      )}
      {phase === "end" && (
        <p className="py-4 text-center text-[12px] text-muted">
          {feed.items.length === 0 ? t("empty") : t("end")}
        </p>
      )}
    </section>
  );
}

function Divider() {
  const t = useTranslations("Feed");
  return (
    <div role="separator" className="my-3 flex items-center gap-3 text-[12px] font-medium text-green-text">
      <span className="h-px flex-1 bg-green" />
      {t("readThisFar")}
      <span className="h-px flex-1 bg-green" />
    </div>
  );
}

function Replies({
  parent,
  reveals,
  onReveal,
  onHide,
}: {
  parent: FeedComment;
  reveals: Record<string, RevealState>;
  onReveal: (id: string) => void;
  onHide: (id: string) => void;
}) {
  const t = useTranslations("Feed");
  const [open, setOpen] = useState(false);
  const replies = usePagedComments(`/api/v1/comments/${parent.id}/replies`, false);
  const { load, phase, cursor, items } = replies;

  // Replies stay folded until asked for, whether or not the parent is readable.
  function toggle() {
    if (!open && items.length === 0 && phase === "idle") void load(null);
    setOpen(!open);
  }

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="ml-5 min-h-11 text-[12px] text-green-text underline underline-offset-2"
      >
        {open ? t("hideReplies") : t("showReplies", { count: parent.replyCount })}
      </button>
      {open && (
        <>
          {items.map((reply) => (
            <CommentCard key={reply.id} isReply comment={reply} reveal={reveals[reply.id]} onReveal={onReveal} onHide={onHide} />
          ))}
          {phase === "loading" && (
            <p role="status" className="ml-5 py-2 text-[12px] text-muted">
              {t("loading")}
            </p>
          )}
          {phase === "error" && (
            <div role="alert" className="ml-5 py-2 text-[12px] text-muted">
              {t("repliesFailed")}{" "}
              <button type="button" onClick={() => void load(cursor)} className="min-h-11 text-green-text underline">
                {t("retry")}
              </button>
            </div>
          )}
          {phase === "idle" && cursor && (
            <button
              type="button"
              onClick={() => void load(cursor)}
              className="ml-5 min-h-11 text-[12px] text-green-text underline underline-offset-2"
            >
              {t("moreReplies")}
            </button>
          )}
        </>
      )}
    </div>
  );
}
