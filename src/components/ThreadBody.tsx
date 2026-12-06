"use client";

import { useState, type ReactNode } from "react";
import { CommentFeed } from "./comments/CommentFeed";
import { ProgressCard, type EditionOption, type SavedProgress } from "./progress/ProgressCard";

interface Props {
  contentNo: number;
  editions: EditionOption[];
  saved: SavedProgress | null;
  children?: ReactNode; // shown between the card and the feed
}

// Keeps the progress card and the comment feed in step: saving a bookmark
// reloads the feed from the top, because what is hidden depends on it. Scrolling
// the feed never writes progress.
export function ThreadBody({ contentNo, editions, saved: initialSaved, children }: Props) {
  const [saved, setSaved] = useState(initialSaved);
  const [feedVersion, setFeedVersion] = useState(0);

  return (
    <>
      <ProgressCard
        contentNo={contentNo}
        editions={editions}
        saved={initialSaved}
        onSaved={(progress) => {
          setSaved(progress);
          setFeedVersion((v) => v + 1);
        }}
      />
      {children}
      <CommentFeed
        key={feedVersion}
        contentNo={contentNo}
        savedPercent={saved ? saved.currentPercent : null}
      />
    </>
  );
}
