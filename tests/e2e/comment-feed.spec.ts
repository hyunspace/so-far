import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const WORK = 1;
const PAPER = "00000000-0000-4000-8000-0000000000e1";
const ORIGIN = { origin: "http://localhost:3200" };

let counter = 0;
async function signIn(page: Page, project: string) {
  const res = await page.request.post("/api/v1/dev/login", {
    headers: ORIGIN,
    data: { nickname: `e2e-feed-${project}-${Date.now()}-${++counter}`, preferredLanguage: "ko" },
  });
  expect(res.ok()).toBe(true);
}
const savedProgress = async (page: Page) =>
  ((await (await page.request.get(`/api/v1/contents/${WORK}/progress`)).json()) as { progress: unknown }).progress;

test("a reader without a bookmark gets cards that cannot be revealed (except admin-hidden ones)", async ({ page }, info) => {
  await signIn(page, info.project.name);
  await page.goto(`/contents/${WORK}`);
  const feed = page.getByRole("region", { name: "진도순 댓글" });
  await expect(feed.getByText("책갈피를 꽂으면 댓글을 볼 수 있어요")).toBeVisible();
  const noProgressCards = feed.getByRole("article").filter({ hasText: "책갈피를 꽂으면 볼 수 있어요" });
  await expect(noProgressCards.first()).toBeVisible();
  await expect(noProgressCards.getByRole("button")).toHaveCount(0);
  // Admin-hidden cards keep their button; the server answers status only.
  await expect(feed.getByText("내 진도보다 앞선 댓글이에요")).toHaveCount(0);
});

test("scrolling, revealing and hiding never change the saved bookmark", async ({ page }, info) => {
  await signIn(page, info.project.name);
  const save = await page.request.put(`/api/v1/contents/${WORK}/progress`, {
    headers: ORIGIN,
    data: { editionId: PAPER, progressType: "PAGE", page: 32 },
  });
  expect(save.ok()).toBe(true);
  const before = await savedProgress(page);

  await page.goto(`/contents/${WORK}`);
  const feed = page.getByRole("region", { name: "진도순 댓글" });
  await expect(feed.getByRole("separator")).toBeVisible();

  const reveal = feed.getByRole("button", { name: "스포일러 보기" }).first();
  await expect(reveal).toBeVisible();
  await reveal.scrollIntoViewIfNeeded();
  await reveal.click();
  const hide = feed.getByRole("button", { name: "스포일러 가리기" }).first();
  await expect(hide).toBeVisible();

  // The body is in the page only while revealed.
  await hide.click();
  await expect(feed.getByRole("button", { name: "스포일러 가리기" })).toHaveCount(0);

  await page.reload();
  await expect(feed.getByRole("button", { name: "스포일러 가리기" })).toHaveCount(0);
  expect(await savedProgress(page)).toEqual(before);
});

test("the feed has no horizontal overflow and passes the axe check", async ({ page }, info) => {
  await signIn(page, info.project.name);
  await page.request.put(`/api/v1/contents/${WORK}/progress`, {
    headers: ORIGIN,
    data: { editionId: PAPER, progressType: "PAGE", page: 128 },
  });
  await page.goto(`/contents/${WORK}`);
  await expect(page.getByRole("region", { name: "진도순 댓글" }).getByRole("article").first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
