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
  contentNo: number;
  editions: EditionOption[];
  saved: SavedProgress | null;
  // Called with the server's answer after each successful save.
  onSaved?: (progress: SavedProgress) => void;
}

type SaveState = "idle" | "saving" | "flash" | "error";
interface Leaf { key: number; back: boolean; delay: number }

const MAX_LEAVES_ON_SCREEN = 28;

// Three values are kept apart on purpose: `draft` is what the person is editing,
// `saved` is what the server holds (changed only by an explicit save), and the
// thread's scroll position (a later feature) never touches either.
export function ProgressCard({ contentNo, editions, saved: initialSaved, onSaved }: Props) {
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
  const editionSummary = (e: EditionOption) =>
    [
      t(`formats.${e.format}` as "formats.PAPER"),
      e.language in LANGUAGES ? t(`languages.${e.language as "ko"}`) : e.language,
    ].join(" · ");
  const editionLabel = (e: EditionOption) =>
    e.publisher ? `${editionSummary(e)} · ${e.publisher}` : editionSummary(e);
  const selectedEditionLabel = editions.some(
    (other) => other.id !== edition.id && other.format === edition.format && other.language === edition.language,
  ) ? editionLabel(edition) : editionSummary(edition);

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
      const res = await fetch(`/api/v1/contents/${contentNo}/progress`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ editionId, ...body }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const { progress } = (await res.json()) as { progress: SavedProgress };
      // The server's answer, not the draft, becomes the saved bookmark.
      setSaved(progress);
      onSaved?.(progress);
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
    ? [t("savedLabel"), savedEdition && savedEdition.id !== editionId ? editionLabel(savedEdition) : null, savedValue]
        .filter(Boolean)
        .join(" · ")
    : t("noneSaved");

  const step = (direction: 1 | -1) => applyDraft(draft + direction);

  return (
    <section
      aria-labelledby="progress-heading"
      className="mx-5 mb-4 rounded-[18px] border border-line bg-paper px-[19px] py-3 shadow-[0_4px_20px_#34493f06]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1">
        <h2 id="progress-heading" className="text-[13px] font-semibold">
          {t("heading")}
        </h2>
        {editions.length > 1 && (
          <label className="relative ml-auto flex min-h-8 min-w-0 max-w-full items-center gap-2 rounded-md bg-[#f0f1eb] px-2.5 py-1 text-[12px] text-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-green-text">
            <span aria-hidden="true" className="min-w-0 wrap-anywhere">{selectedEditionLabel}</span>
            <span aria-hidden="true" className="shrink-0 text-muted">⌄</span>
            <select
              aria-label={t("editionGroup")}
              value={editionId}
              disabled={saving}
              onChange={(e) => selectEdition(e.target.value)}
              className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
            >
              {editions.map((e) => (
                <option key={e.id} value={e.id}>{editionLabel(e)}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {saved && saved.editionId !== editionId && (
        <p className="mt-2 text-[11px] leading-relaxed text-muted">{t("editionChangeNote")}</p>
      )}

      <div className="relative mt-2">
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
            <strong className="font-serif text-[44px] font-normal leading-none tracking-[-2px] text-[#405640] tabular-nums">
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
        <button
          type="button"
          aria-label={mode === "PAGE" ? t("previousPage") : t("previousPercent")}
          disabled={draft <= 0}
          onClick={() => step(-1)}
          className="absolute left-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-[20px] text-muted hover:bg-paper/70 disabled:opacity-40"
        >
          ‹
        </button>
        <button
          type="button"
          aria-label={mode === "PAGE" ? t("nextPage") : t("nextPercent")}
          disabled={draft >= max}
          onClick={() => step(1)}
          className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-[20px] text-muted hover:bg-paper/70 disabled:opacity-40"
        >
          ›
        </button>
      </div>
      <p className="mb-2 mt-1.5 text-center text-[10px] text-muted">{t("hint")}</p>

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
      <div className="mb-2 flex justify-between text-[10px] text-muted">
        <span>{t("start")}</span>
        <span>{t("end")}</span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label={t("numberLabel")}
            value={text}
            onChange={(e) => onTyped(e.target.value)}
            onBlur={() => setText(String(draft))}
            className="h-8 w-16 rounded-md border border-line bg-white px-2 text-center font-semibold text-ink"
          />
          <span className="min-w-12 text-[11px] text-muted">
            {mode === "PAGE" ? t("unitPage", { total: edition.totalPages ?? 0 }) : t("unitPercent")}
          </span>
        </div>
        <button
          type="button"
          onClick={saveBookmark}
          disabled={!canSave}
          className="ml-auto min-h-8 min-w-11 rounded-md bg-[#5e7458] px-3 py-1 text-[12px] font-semibold text-white disabled:opacity-55"
        >
          {saving ? t("saving") : t("save")}
        </button>
      </div>

      <div className="mt-1 flex items-center gap-2">
        <div className="min-w-0 flex-1 py-2 text-[11px] text-green-text">
          <p className="wrap-anywhere">{savedLine}</p>
          <div aria-live="polite">
            {saveState === "flash" && <p>{t("savedFlash")}</p>}
          </div>
        </div>
        {isCompleted ? (
          <span className="shrink-0 rounded-full bg-[#e5ecdf] px-2.5 py-1 text-[11px] font-semibold text-[#4d6648]">
            {t("completed")}
          </span>
        ) : (
          <button
            type="button"
            onClick={markCompleted}
            disabled={saving}
            className="min-h-11 shrink-0 rounded text-[12px] text-green-text underline underline-offset-4 disabled:opacity-40"
          >
            {t("complete")}
          </button>
        )}
      </div>
      {saveState === "error" && (
        <p role="alert" className="text-[11px] text-[#a14d3f]">{t("saveFailed")}</p>
      )}
      {isCompleted && <p className="text-[11px] text-muted">{t("completeHint")}</p>}
    </section>
  );
}

const LANGUAGES: Record<string, true> = { ko: true, en: true };
