// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommentFeed } from "@/components/comments/CommentFeed";
import ko from "@/i18n/messages/ko.json";

const base = { parentId: null, page: null, author: { nickname: "bob" }, createdAt: "2026-12-01T00:00:00.000Z", likeCount: 0, replyCount: 0 };
const visible = (id: string, percent: number, content: string, replyCount = 0) => ({
  ...base, id, percent, replyCount, visibility: "VISIBLE", content, language: "ko",
  edition: { id: "e", publisher: "민음사", language: "ko", format: "PAPER" },
});
const hidden = (id: string, percent: number, hiddenReason = "PROGRESS", canReveal = true) => ({
  ...base, id, percent, visibility: "HIDDEN", hiddenReason, canReveal,
});
const page = (comments: unknown[], nextCursor: string | null = null, hasSavedProgress = true) => ({ comments, nextCursor, hasSavedProgress });

const fetchMock = vi.fn();
const respond = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderFeed = (savedPercent: number | null = 40) =>
  render(
    <NextIntlClientProvider locale="ko" messages={ko}>
      <CommentFeed contentNo={1} savedPercent={savedPercent} />
    </NextIntlClientProvider>,
  );

describe("feed rendering", () => {
  it("shows readable comments and a hidden card without any body text", async () => {
    respond(page([visible("1", 10, "초반 이야기"), hidden("2", 70, "PROGRESS")]));
    renderFeed();
    expect(await screen.findByText("초반 이야기")).toBeTruthy();
    expect(screen.getByText("내 진도보다 앞선 댓글이에요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "스포일러 보기" })).toBeTruthy();
    expect(screen.getByText("민음사 · 10%")).toBeTruthy();
  });

  it("draws the read-this-far line before the first comment past the bookmark", async () => {
    respond(page([visible("1", 10, "a"), hidden("2", 70)]));
    renderFeed(40);
    await screen.findByText("a");
    const articles = screen.getAllByRole("article");
    const line = screen.getByRole("separator");
    expect(line.textContent).toContain("여기까지 읽었어요");
    expect(articles[0]!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.compareDocumentPosition(articles[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("explains an empty thread and a missing bookmark", async () => {
    respond(page([], null, false));
    renderFeed(null);
    expect(await screen.findByText("아직 올라온 댓글이 없어요")).toBeTruthy();
    expect(screen.getByText("책갈피를 꽂으면 댓글을 볼 수 있어요")).toBeTruthy();
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("offers no reveal button where the server forbids it", async () => {
    respond(page([hidden("1", 10, "NO_PROGRESS", false)], null, false));
    renderFeed(null);
    await screen.findByText("책갈피를 꽂으면 볼 수 있어요");
    expect(screen.queryByRole("button", { name: "스포일러 보기" })).toBeNull();
  });
});

describe("loading and failure", () => {
  it("retries a failed first load", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    respond(page([visible("1", 10, "다시 불러옴")]));
    renderFeed();
    await userEvent.click(await screen.findByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("다시 불러옴")).toBeTruthy();
  });

  it("loads the next page with the cursor when the sentinel appears, once", async () => {
    let fire: (entries: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal("IntersectionObserver", class {
      constructor(cb: typeof fire) { fire = cb; }
      observe() {}
      disconnect() {}
    });
    respond(page([visible("1", 10, "첫 쪽")], "CUR1"));
    respond(page([visible("2", 20, "둘째 쪽")], null));
    renderFeed();
    await screen.findByText("첫 쪽");
    fire([{ isIntersecting: true }]);
    fire([{ isIntersecting: true }]);
    expect(await screen.findByText("둘째 쪽")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]![0]).toBe("/api/v1/contents/1/comments?cursor=CUR1");
    expect(screen.getByText("마지막 댓글이에요")).toBeTruthy();
  });
});

describe("spoiler reveal", () => {
  it("opens a hidden card, then hides it again without another request", async () => {
    respond(page([hidden("2", 70)]));
    renderFeed();
    const open = await screen.findByRole("button", { name: "스포일러 보기" });
    respond({ status: "REVEALED", comment: visible("2", 70, "후반 반전") });
    await userEvent.click(open);
    expect(fetchMock.mock.calls[1]![0]).toBe("/api/v1/comments/2/reveal");
    expect(fetchMock.mock.calls[1]![1]).toMatchObject({ method: "POST" });
    expect(await screen.findByText("후반 반전")).toBeTruthy();

    const calls = fetchMock.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: "스포일러 가리기" }));
    expect(screen.queryByText("후반 반전")).toBeNull();
    expect(screen.getByRole("button", { name: "스포일러 보기" })).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBe(calls);
  });

  it("shows an admin-hidden notice and no body after reveal", async () => {
    respond(page([hidden("3", 10, "MODERATION")]));
    renderFeed();
    respond({ status: "MODERATED", id: "3" });
    await userEvent.click(await screen.findByRole("button", { name: "스포일러 보기" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "스포일러 보기" })).toBeNull());
    expect(screen.getByText("관리자에 의해 숨겨진 댓글입니다")).toBeTruthy();
  });

  it("does not offer 'hide' on comments that were readable from the start", async () => {
    respond(page([visible("1", 10, "원래 보이는 글")]));
    renderFeed();
    await screen.findByText("원래 보이는 글");
    expect(screen.queryByRole("button", { name: "스포일러 가리기" })).toBeNull();
  });

  it("reports a failed reveal and allows trying again", async () => {
    respond(page([hidden("2", 70)]));
    renderFeed();
    const button = await screen.findByRole("button", { name: "스포일러 보기" });
    respond({ error: { code: "PROGRESS_REQUIRED" } }, 403);
    await userEvent.click(button);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "스포일러 보기" })).toBeTruthy();
  });
});

describe("replies", () => {
  it("folds replies until asked, and each hidden reply has its own reveal", async () => {
    respond(page([{ ...hidden("1", 70), replyCount: 1 }]));
    renderFeed();
    const toggle = await screen.findByRole("button", { name: "답글 1개 보기" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    respond(page([{ ...hidden("r1", 70, "PARENT"), parentId: "1" }]));
    await userEvent.click(toggle);
    const reply = await screen.findByText("가려진 댓글의 답글이에요");
    expect(fetchMock.mock.calls[1]![0]).toBe("/api/v1/comments/1/replies");

    respond({ status: "REVEALED", comment: { ...visible("r1", 70, "답글 본문"), parentId: "1" } });
    const replyCard = reply.closest("article")!;
    await userEvent.click(within(replyCard).getByRole("button", { name: "스포일러 보기" }));
    expect(await screen.findByText("답글 본문")).toBeTruthy();
  });
});
