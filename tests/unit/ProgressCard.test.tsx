// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ProgressCard,
  type EditionOption,
  type SavedProgress,
} from "@/components/progress/ProgressCard";
import en from "@/i18n/messages/en.json";
import ko from "@/i18n/messages/ko.json";

const paper: EditionOption = { id: "paper", publisher: "민음사", language: "ko", format: "PAPER", totalPages: 320 };
const ebook: EditionOption = { id: "ebook", publisher: null, language: "en", format: "EBOOK", totalPages: null };
const savedPaper: SavedProgress = { editionId: "paper", progressType: "PAGE", currentPage: 128, currentPercent: 40, status: "READING" };

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderCard(props: { editions?: EditionOption[]; saved?: SavedProgress | null; locale?: "ko" | "en" } = {}) {
  const locale = props.locale ?? "ko";
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "ko" ? ko : en}>
      <ProgressCard contentId="work-1" editions={props.editions ?? [paper]} saved={props.saved === undefined ? savedPaper : props.saved} />
    </NextIntlClientProvider>,
  );
}
const slider = () => screen.getByRole("slider") as HTMLInputElement;
const number = () => screen.getByLabelText("독서 진도 숫자") as HTMLInputElement;
const saveButton = () => screen.getByRole("button", { name: "책갈피 꽂기" }) as HTMLButtonElement;
const respond = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body });

describe("starting state", () => {
  it("shows the saved page with the matching percent and nothing to save", () => {
    renderCard();
    expect(slider().value).toBe("128");
    expect(number().value).toBe("128");
    expect(screen.getByText("320페이지 중 · 40%")).toBeTruthy();
    expect(screen.getByText("저장된 책갈피 · 128쪽 · 40%")).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
  });

  it("starts at 0 with a savable bookmark when nothing is saved yet", () => {
    renderCard({ saved: null });
    expect(slider().value).toBe("0");
    expect(screen.getByText(/아직 책갈피가 없어요/)).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
  });

  it("uses percent mode for an edition without a page count", () => {
    renderCard({ editions: [ebook], saved: { editionId: "ebook", progressType: "PERCENT", currentPage: null, currentPercent: 70, status: "READING" } });
    expect(slider().max).toBe("100");
    expect(slider().value).toBe("70");
    expect(screen.getByText("독서 진도")).toBeTruthy();
    expect(screen.getByLabelText("독서 진도 숫자")).toBeTruthy();
  });

  it("renders English text and its own accessible names", () => {
    renderCard({ locale: "en" });
    expect(screen.getByRole("slider", { name: "Reading progress" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Place bookmark" })).toBeTruthy();
    expect(screen.getByText("of 320 pages · 40%")).toBeTruthy();
  });
});

describe("three controls, one draft", () => {
  it("typing a number moves the slider and enables saving without calling the server", async () => {
    renderCard();
    await userEvent.clear(number());
    await userEvent.type(number(), "200");
    expect(slider().value).toBe("200");
    expect(screen.getByText("320페이지 중 · 62%")).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("dragging the slider updates the number and the readout", () => {
    renderCard();
    fireEvent.change(slider(), { target: { value: "64" } });
    expect(number().value).toBe("64");
    expect(screen.getByText("320페이지 중 · 20%")).toBeTruthy();
    expect(slider().getAttribute("aria-valuetext")).toBe("320쪽 중 64쪽, 20%");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("the previous and next buttons move one step and stop at the ends", async () => {
    renderCard({ saved: null });
    const previous = screen.getByRole("button", { name: "이전 페이지" }) as HTMLButtonElement;
    const next = screen.getByRole("button", { name: "다음 페이지" }) as HTMLButtonElement;
    expect(previous.disabled).toBe(true);
    await userEvent.click(next);
    await userEvent.click(next);
    expect(number().value).toBe("2");
    await userEvent.click(previous);
    expect(slider().value).toBe("1");
    fireEvent.change(slider(), { target: { value: "320" } });
    expect(next.disabled).toBe(true);
  });

  it("swiping left moves forward and right moves back, without calling the server", () => {
    renderCard();
    const stage = screen.getByRole("group");
    fireEvent.pointerDown(stage, { clientX: 200, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(stage, { clientX: 160, clientY: 52, pointerId: 1 });
    expect(slider().value).toBe("138");
    fireEvent.pointerMove(stage, { clientX: 240, clientY: 52, pointerId: 1 });
    expect(slider().value).toBe("118");
    fireEvent.pointerUp(stage, { pointerId: 1 });
    fireEvent.pointerMove(stage, { clientX: 100, clientY: 52, pointerId: 1 });
    expect(slider().value).toBe("118");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores a mostly vertical drag so the page can scroll", () => {
    renderCard();
    const stage = screen.getByRole("group");
    fireEvent.pointerDown(stage, { clientX: 200, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(stage, { clientX: 170, clientY: 200, pointerId: 1 });
    expect(slider().value).toBe("128");
  });
});

describe("number field editing", () => {
  it("may be empty while typing and is restored when left", async () => {
    renderCard();
    await userEvent.clear(number());
    expect(number().value).toBe("");
    expect(slider().value).toBe("128");
    await userEvent.tab();
    expect(number().value).toBe("128");
  });

  it("rejects fractional and non-numeric entries and clamps large ones", async () => {
    renderCard();
    await userEvent.clear(number());
    await userEvent.type(number(), "1.5");
    expect(slider().value).toBe("1");
    await userEvent.clear(number());
    await userEvent.type(number(), "9999");
    expect(slider().value).toBe("320");
    await userEvent.tab();
    expect(number().value).toBe("320");
    await userEvent.clear(number());
    await userEvent.type(number(), "abc");
    await userEvent.tab();
    expect(number().value).toBe("320");
  });
});

describe("saving", () => {
  it("sends the page, then shows the server's saved value", async () => {
    renderCard();
    fireEvent.change(slider(), { target: { value: "200" } });
    respond(200, { progress: { editionId: "paper", progressType: "PAGE", currentPage: 200, currentPercent: 62, status: "READING" } });
    await userEvent.click(saveButton());

    await waitFor(() => expect(screen.getByText("저장된 책갈피 · 200쪽 · 62%")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/contents/work-1/progress");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ editionId: "paper", progressType: "PAGE", page: 200 });
    expect(screen.getByText("책갈피를 꽂았어요")).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
  });

  it("sends only a percent in percent mode", async () => {
    renderCard({ editions: [ebook], saved: null });
    fireEvent.change(slider(), { target: { value: "35" } });
    respond(200, { progress: { editionId: "ebook", progressType: "PERCENT", currentPage: null, currentPercent: 35, status: "READING" } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ editionId: "ebook", progressType: "PERCENT", percent: 35 });
  });

  it("keeps the previous bookmark and allows a retry when saving fails", async () => {
    renderCard();
    fireEvent.change(slider(), { target: { value: "200" } });
    respond(500, { error: { code: "X" } });
    await userEvent.click(saveButton());

    expect((await screen.findByRole("alert")).textContent).toContain("저장하지 못했어요");
    expect(screen.getByText("저장된 책갈피 · 128쪽 · 40%")).toBeTruthy();
    expect(slider().value).toBe("200");
    expect(saveButton().disabled).toBe(false);

    respond(200, { progress: { editionId: "paper", progressType: "PAGE", currentPage: 200, currentPercent: 62, status: "READING" } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText("저장된 책갈피 · 200쪽 · 62%")).toBeTruthy());
  });

  it("treats a network failure like a failed save", async () => {
    renderCard();
    fireEvent.change(slider(), { target: { value: "10" } });
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await userEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("저장된 책갈피 · 128쪽 · 40%")).toBeTruthy();
  });

  it("disables the button while saving so a double tap cannot send twice", async () => {
    renderCard();
    fireEvent.change(slider(), { target: { value: "200" } });
    let finish: (value: unknown) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await userEvent.click(saveButton());
    const busy = screen.getByRole("button", { name: "저장하는 중…" }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    await userEvent.click(busy);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish({ ok: true, status: 200, json: async () => ({ progress: { editionId: "paper", progressType: "PAGE", currentPage: 200, currentPercent: 62, status: "READING" } }) });
    await waitFor(() => expect(screen.getByText("저장된 책갈피 · 200쪽 · 62%")).toBeTruthy());
  });
});

describe("finishing a book", () => {
  it("marks it completed at the last page", async () => {
    renderCard();
    respond(200, { progress: { editionId: "paper", progressType: "PAGE", currentPage: 320, currentPercent: 100, status: "COMPLETED" } });
    await userEvent.click(screen.getByRole("button", { name: "완독했어요" }));
    await waitFor(() => expect(screen.getByText("완독")).toBeTruthy());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ editionId: "paper", completed: true, progressType: "PAGE" });
    expect(slider().value).toBe("320");
    expect(screen.queryByRole("button", { name: "완독했어요" })).toBeNull();
    expect(saveButton().disabled).toBe(true);
  });
});

describe("switching editions", () => {
  const two = { editions: [paper, ebook] };

  const editionSelect = () => screen.getByRole("combobox", { name: "읽는 판본" }) as HTMLSelectElement;

  it("shows a short current edition with full labels in the picker", () => {
    renderCard(two);
    expect(editionSelect().value).toBe("paper");
    expect(screen.getByText("종이책 · 한국어")).toBeTruthy();
    expect(screen.getByRole("option", { name: "종이책 · 한국어 · 민음사" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "전자책 · English" })).toBeTruthy();
  });

  it("keeps the publisher visible when two editions share their format and language", () => {
    renderCard({ editions: [paper, { ...paper, id: "another-paper", publisher: "문학동네" }] });
    expect(screen.getByText("종이책 · 한국어 · 민음사", { selector: "span" })).toBeTruthy();
  });

  it("starts the other edition from zero instead of converting pages, with a notice", async () => {
    renderCard(two);
    await userEvent.selectOptions(editionSelect(), "ebook");
    expect(slider().max).toBe("100");
    expect(slider().value).toBe("0");
    expect(screen.getByText(/자동으로 옮기지 않아요/)).toBeTruthy();
    expect(screen.getByText("저장된 책갈피 · 종이책 · 한국어 · 민음사 · 128쪽 · 40%")).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("saves in the new edition's mode and restores the old value when switching back", async () => {
    renderCard(two);
    await userEvent.selectOptions(editionSelect(), "ebook");
    fireEvent.change(slider(), { target: { value: "12" } });
    respond(200, { progress: { editionId: "ebook", progressType: "PERCENT", currentPage: null, currentPercent: 12, status: "READING" } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ editionId: "ebook", progressType: "PERCENT", percent: 12 });
    await waitFor(() => expect(saveButton().disabled).toBe(true));

    await userEvent.selectOptions(editionSelect(), "paper");
    expect(slider().value).toBe("0");
  });
});

describe("page-turning layers", () => {
  it("adds layers when the value jumps and caps them", () => {
    renderCard();
    expect(screen.getByTestId("sheets").children).toHaveLength(0);
    fireEvent.change(slider(), { target: { value: "300" } });
    expect(screen.getByTestId("sheets").children.length).toBeGreaterThan(0);
    for (let i = 0; i < 12; i++) {
      fireEvent.change(slider(), { target: { value: String(i % 2 ? 0 : 320) } });
    }
    expect(screen.getByTestId("sheets").children.length).toBeLessThanOrEqual(28);
  });

  it("shows no animation when the reader prefers reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    renderCard();
    fireEvent.change(slider(), { target: { value: "300" } });
    expect(screen.getByTestId("sheets").children).toHaveLength(0);
    expect(slider().value).toBe("300");
  });
});

describe("accessibility", () => {
  it("gives every control an accessible name and a labelled region", () => {
    renderCard({ editions: [paper, ebook] });
    expect(screen.getByRole("region", { name: "나의 책갈피" })).toBeTruthy();
    for (const name of ["독서 진도", "독서 진도 숫자", "이전 페이지", "다음 페이지", "책갈피 꽂기", "완독했어요"]) {
      expect(screen.getByRole(name.includes("숫자") ? "textbox" : name === "독서 진도" ? "slider" : "button", { name })).toBeTruthy();
    }
    expect(screen.getByRole("combobox", { name: "읽는 판본" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "좌우로 밀어 독서 진도 변경" })).toBeTruthy();
  });

  it("hides the decorative readout and page layers from assistive technology", () => {
    renderCard();
    expect(screen.getByTestId("sheets").getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("320페이지 중 · 40%").closest("[aria-hidden='true']")).not.toBeNull();
  });
});
