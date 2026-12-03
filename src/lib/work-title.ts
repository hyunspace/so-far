export interface WorkTitle {
  ko: string | null;
  en: string | null;
  original: string | null;
}

// Shows the title in the reader's language first and falls back to any other
// title the work has.
export function pickTitle(title: WorkTitle, locale: string): string {
  const ordered =
    locale === "en"
      ? [title.en, title.original, title.ko]
      : [title.ko, title.original, title.en];
  return ordered.find((t): t is string => !!t) ?? "";
}
