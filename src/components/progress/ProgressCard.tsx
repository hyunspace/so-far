"use client";

import { useRef, useState, type PointerEvent } from "react";
import { useTranslations } from "next-intl";
import {
  clampProgress,
  leafCount,
  maxValue,
  parseTypedProgress,
  percentOf,
  progressMode,
  swipeValue,
} from "@/lib/progress-ui";

export interface EditionOption {
  id: string;
  publisher: string | null;
  language: string;
  format: string;
  totalPages: number | null;
}

export interface SavedProgress {
  editionId: string;
  progressType: "PAGE" | "PERCENT";
  currentPage: number | null;
  currentPercent: number;
  status: "READING" | "COMPLETED";
}

interface Props {
  contentId: string;
  editions: EditionOption[];
  saved: SavedProgress | null;
}

type SaveState = "idle" | "saving" | "flash" | "error";
interface Leaf { key: number; back: boolean; delay: number }

const MAX_LEAVES_ON_SCREEN = 28;

// Three values are kept apart on purpose: `draft` is what the person is editing,
// `saved` is what the server holds (changed only by an explicit save), and the
// thread's scroll position (a later feature) never touches either.
export function ProgressCard({ contentId, editions, saved: initialSaved }: Props) {
  const t = useTranslations("Progress");
  const [saved, setSaved] = useState(initialSaved);
  const [editionId, setEditionId] = useState(initialSaved?.editionId ?? editions[0]!.id);

  const edition = editions.find((e) => e.id === editionId) ?? editions[0]!;
  const mode = progressMode(edition.totalPages);
  const max = maxValue(mode, edition.totalPages);

  const valueSavedFor = (progress: SavedProgress | null, target: EditionOption) =>
    progress && progress.editionId === target.id
      ? progressMode(target.totalPages) === "PAGE"
        ? (progress.currentPage ?? 0)
        : progress.currentPercent
      : 0;

  const [draft, setDraft] = useState(() => valueSavedFor(initialSaved, edition));
  const [text, setText] = useState(String(draft));
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [leaves, setLeaves] = useState<Leaf[]>([]);
  const leafKey = useRef(0);
  const swipe = useRef<{ x: number; y: number; base: number } | null>(null);

  const percent = percentOf(mode, draft, edition.totalPages);
  const editionLabel = (e: EditionOption) =>
    [t(`formats.${e.format}` as "formats.PAPER"), e.language in LANGUAGES ? t(`languages.${e.language as "ko"}`) : e.language, e.publisher]
      .filter(Boolean)
      .join(" · ");

  function flip(delta: number) {
    if (delta === 0 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const added = Array.from({ length: leafCount(delta, mode) }, (_, i) => ({
      key: ++leafKey.current,
      back: delta < 0,
      delay: i * 45,
    }));
    setLeaves((current) => [...current, ...added].slice(-MAX_LEAVES_ON_SCREEN));
  }

  function applyDraft(next: number, options: { syncText?: boolean } = {}) {
    const value = clampProgress(next, max);
    if (value !== draft) flip(value - draft);
    setDraft(value);
    if (options.syncText !== false) setText(String(value));
    if (saveState !== "saving") setSaveState("idle");
  }

  function onTyped(raw: string) {
    setText(raw);
    const parsed = parseTypedProgress(raw, max);
    // An empty or partial entry leaves the draft alone until the field is left.
    if (parsed !== null) applyDraft(parsed, { syncText: false });
  }

  function selectEdition(id: string) {
    if (id === editionId) return;
    const next = editions.find((e) => e.id === id)!;
    // Positions are never converted between editions: start from the saved
    // value only when it belongs to this edition, otherwise from zero.
    const value = valueSavedFor(saved, next);
    setEditionId(id);
    setDraft(value);
    setText(String(value));
    setSaveState("idle");
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    swipe.current = { x: e.clientX, y: e.clientY, base: draft };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const start = swipe.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    // Mostly vertical movement is a page scroll, not a progress change.
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
      applyDraft(swipeValue(start.base, dx, mode, max));
    }
  }
  const endSwipe = () => {
    swipe.current = null;
  };

  const isSameAsSaved =
    !!saved &&
    saved.editionId === editionId &&
    saved.progressType === mode &&
    (mode === "PAGE" ? saved.currentPage === draft : saved.currentPercent === draft);
  const saving = saveState === "saving";
  const canSave = !saving && !isSameAsSaved;
  const isCompleted = saved?.status === "COMPLETED" && saved.editionId === editionId;

  async function send(body: Record<string, unknown>, after?: (progress: SavedProgress) => void) {
    setSaveState("saving");
    try {
      const res = await fetch(`/api/v1/contents/${contentId}/progress`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ editionId, ...body }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const { progress } = (await res.json()) as { progress: SavedProgress };
      // The server's answer, not the draft, becomes the saved bookmark.
      setSaved(progress);
      after?.(progress);
      setSaveState("flash");
    } catch {
      setSaveState("error");
    }
  }

  const saveBookmark = () =>
    send(mode === "PAGE" ? { progressType: "PAGE", page: draft } : { progressType: "PERCENT", percent: draft });
  const markCompleted = () =>
    send({ completed: true, progressType: mode }, (progress) => {
      const value = mode === "PAGE" ? (progress.currentPage ?? max) : progress.currentPercent;
      flip(value - draft);
      setDraft(value);
      setText(String(value));
    });

  const savedEdition = saved && editions.find((e) => e.id === saved.editionId);
  const savedValue = saved
    ? saved.progressType === "PAGE"
      ? t("savedPageValue", { page: saved.currentPage ?? 0, percent: saved.currentPercent })
      : t("savedPercentValue", { percent: saved.currentPercent })
    : null;
  const savedLine = saved
    ? [t("savedLabel"), editions.length > 1 && savedEdition ? editionLabel(savedEdition) : null, savedValue]
        .filter(Boolean)
        .join(" · ")
    : t("noneSaved");

  const step = (direction: 1 | -1) => applyDraft(draft + direction);

  return (
    <section
      aria-labelledby="progress-heading"
      className="mx-5 mb-[22px] rounded-[18px] border border-line bg-paper p-[19px] shadow-[0_4px_20px_#34493f06]"
    >
      <div className="flex items-center justify-between gap-2.5">
        <h2 id="progress-heading" className="text-[13px] font-semibold">
          {t("heading")}
        </h2>
        {isCompleted && (
          <span className="rounded-full bg-[#e5ecdf] px-2.5 py-1 text-[11px] font-semibold text-[#4d6648]">
            {t("completed")}
          </span>
        )}
      </div>

      {editions.length > 1 && (
        <div role="radiogroup" aria-label={t("editionGroup")} className="mt-3 flex flex-wrap gap-1.5">
          {editions.map((e) => (
            <button
              key={e.id}
              type="button"
              role="radio"
              aria-checked={e.id === editionId}
              onClick={() => selectEdition(e.id)}
              className={`min-h-11 rounded-lg px-3 text-[12px] ${
                e.id === editionId ? "bg-ink text-white" : "bg-[#f0f1eb] text-muted"
              }`}
            >
              {editionLabel(e)}
            </button>
          ))}
        </div>
      )}
      {saved && saved.editionId !== editionId && (
        <p className="mt-2 text-[11px] leading-relaxed text-muted">{t("editionChangeNote")}</p>
      )}

      <div
        role="group"
        aria-label={t("stageLabel")}
        className="progress-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endSwipe}
        onPointerCancel={endSwipe}
        onLostPointerCapture={endSwipe}
      >
        <div className="sheets" aria-hidden="true" data-testid="sheets">
          {leaves.map((leaf) => (
            <div
              key={leaf.key}
              className={leaf.back ? "leaf leaf-back" : "leaf"}
              style={{ animationDelay: `${leaf.delay}ms` }}
              onAnimationEnd={() => setLeaves((c) => c.filter((l) => l.key !== leaf.key))}
            />
          ))}
        </div>
        <div className="progress-readout" aria-hidden="true">
          <strong className="font-serif text-[44px] leading-none tracking-[-2px] text-[#405640] tabular-nums">
            {draft}
            <span className="text-[20px]">{mode === "PAGE" ? "p" : "%"}</span>
          </strong>
          <div className="mt-[7px] text-[11px] text-muted">
            {mode === "PAGE"
              ? t("readoutPage", { total: edition.totalPages ?? 0, percent })
              : t("readoutPercent")}
          </div>
        </div>
      </div>
      <p className="mb-[15px] mt-2 text-center text-[10px] text-muted">{t("hint")}</p>

      <input
        type="range"
        className="progress-range"
        aria-label={t("sliderLabel")}
        aria-valuetext={
          mode === "PAGE"
            ? t("sliderValuePage", { value: draft, total: edition.totalPages ?? 0, percent })
            : t("sliderValuePercent", { value: draft })
        }
        min={0}
        max={max}
        step={1}
        value={draft}
        style={{ "--fill": `${(draft / max) * 100}%` } as React.CSSProperties}
        onChange={(e) => applyDraft(Number(e.target.value))}
      />
      <div className="mb-[17px] flex justify-between text-[10px] text-muted">
        <span>{t("start")}</span>
        <span>{t("end")}</span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label={mode === "PAGE" ? t("previousPage") : t("previousPercent")}
            disabled={draft <= 0}
            onClick={() => step(-1)}
            className="grid size-11 place-items-center rounded-lg border border-line bg-white text-[18px] disabled:opacity-40"
          >
            ‹
          </button>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label={t("numberLabel")}
            value={text}
            onChange={(e) => onTyped(e.target.value)}
            onBlur={() => setText(String(draft))}
            className="h-11 w-[72px] rounded-lg border border-line bg-white px-2 text-center font-semibold text-ink"
          />
          <span className="min-w-12 text-[11px] text-muted">
            {mode === "PAGE" ? t("unitPage", { total: edition.totalPages ?? 0 }) : t("unitPercent")}
          </span>
          <button
            type="button"
            aria-label={mode === "PAGE" ? t("nextPage") : t("nextPercent")}
            disabled={draft >= max}
            onClick={() => step(1)}
            className="grid size-11 place-items-center rounded-lg border border-line bg-white text-[18px] disabled:opacity-40"
          >
            ›
          </button>
        </div>
        <button
          type="button"
          onClick={saveBookmark}
          disabled={!canSave}
          className="min-h-11 w-full rounded-[9px] bg-[#758a70] px-4 text-[12px] font-semibold text-white disabled:opacity-55"
        >
          {saving ? t("saving") : t("save")}
        </button>
      </div>

      <p className="mt-3 min-h-3.5 text-[11px] text-green-text">{savedLine}</p>
      <div aria-live="polite" className="min-h-4 text-[11px]">
        {saveState === "flash" && <span className="text-green-text">{t("savedFlash")}</span>}
        {saveState === "error" && (
          <span role="alert" className="text-[#a14d3f]">
            {t("saveFailed")}
          </span>
        )}
      </div>

      <div className="mt-1 flex items-center gap-3">
        <button
          type="button"
          onClick={markCompleted}
          disabled={saving || isCompleted}
          className="min-h-11 text-[12px] text-[#5e7458] underline underline-offset-4 disabled:opacity-40 disabled:no-underline"
        >
          {t("complete")}
        </button>
        {isCompleted && <span className="text-[10px] text-muted">{t("completeHint")}</span>}
      </div>
    </section>
  );
}

const LANGUAGES: Record<string, true> = { ko: true, en: true };
