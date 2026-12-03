// Pure helpers for the progress card. Keeping them free of React makes the
// number / slider / swipe synchronisation easy to test.
import { percentFromPage } from "./progress";

export type ProgressMode = "PAGE" | "PERCENT";

// An edition with a known page count is tracked by page; every other edition
// (ebooks, unknown length) by integer percent.
export function progressMode(totalPages: number | null): ProgressMode {
  return totalPages !== null && totalPages > 0 ? "PAGE" : "PERCENT";
}

export function maxValue(mode: ProgressMode, totalPages: number | null): number {
  return mode === "PAGE" && totalPages ? totalPages : 100;
}

export function clampProgress(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(0, Math.trunc(value)));
}

export function percentOf(
  mode: ProgressMode,
  value: number,
  totalPages: number | null,
): number {
  return mode === "PAGE" && totalPages ? percentFromPage(value, totalPages) : value;
}

// Parses what a person typed into the number field. Only whole non-negative
// numbers are accepted; an empty or partial entry returns null so the field can
// stay empty while editing.
export function parseTypedProgress(text: string, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  return clampProgress(Number(text), max);
}

// Horizontal drag distance to a progress change. Dragging left moves forward,
// like turning pages. Percent mode moves more slowly per pixel.
export function swipeValue(
  base: number,
  deltaX: number,
  mode: ProgressMode,
  max: number,
): number {
  const pixelsPerStep = mode === "PAGE" ? 4 : 8;
  return clampProgress(base + Math.round(-deltaX / pixelsPerStep), max);
}

const MAX_LEAVES_PER_CHANGE = 7;

// How many paper layers a change flips; bigger jumps flip more, capped so the
// animation stays cheap.
export function leafCount(delta: number, mode: ProgressMode): number {
  if (delta === 0) return 0;
  const perLeaf = mode === "PAGE" ? 8 : 3;
  return Math.min(MAX_LEAVES_PER_CHANGE, Math.max(1, Math.ceil(Math.abs(delta) / perLeaf)));
}
