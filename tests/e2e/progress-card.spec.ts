import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The seed work is the first content, so its public number is 1 after the
// setup truncates with restart identity.
const WORK = 1;
const PAPER = "00000000-0000-4000-8000-0000000000e1";
const SHOTS = process.env.SCREENSHOT_DIR;

let counter = 0;
// Every test signs in as a brand-new reader, so tests never share progress.
async function signIn(page: Page, project: string) {
  const nickname = `e2e-${project}-${Date.now()}-${++counter}`;
  const res = await page.request.post("/api/v1/dev/login", {
    headers: { origin: "http://localhost:3200" },
    data: { nickname, preferredLanguage: "ko" },
  });
  expect(res.ok()).toBe(true);
  return nickname;
}
async function savePage(page: Page, pageNumber: number) {
  const res = await page.request.put(`/api/v1/contents/${WORK}/progress`, {
    headers: { origin: "http://localhost:3200" },
    data: { editionId: PAPER, progressType: "PAGE", page: pageNumber },
  });
  expect(res.ok()).toBe(true);
}
const savedProgress = async (page: Page) =>
  ((await (await page.request.get(`/api/v1/contents/${WORK}/progress`)).json()) as { progress: { currentPage: number | null; currentPercent: number } | null }).progress;
const shot = async (page: Page, name: string, project: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-${name}.png`, fullPage: true });
};

test("signed-out visitors see a sign-in prompt, and the dev box signs them in", async ({ page }, info) => {
  await page.goto(`/contents/${WORK}`);
  await expect(page.getByText("로그인하면 책갈피를 꽂고")).toBeVisible();
  await expect(page.getByRole("region", { name: "나의 책갈피" })).toHaveCount(0);
  await shot(page, "signed-out", info.project.name);

  await page.getByLabel("닉네임").fill(`e2e-box-${Date.now()}`);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page.getByRole("region", { name: "나의 책갈피" })).toBeVisible();
  await expect(page.getByText("아직 책갈피가 없어요")).toBeVisible();
});

test("fits the viewport, with comfortable touch targets", async ({ page }, info) => {
  await signIn(page, info.project.name);
  await page.goto(`/contents/${WORK}`);
  const card = page.getByRole("region", { name: "나의 책갈피" });
  await expect(card).toBeVisible();
  await shot(page, "card", info.project.name);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  const compactControls = [
    card.getByRole("combobox", { name: "읽는 판본" }),
    card.getByRole("textbox", { name: "독서 진도 숫자" }),
    card.getByRole("button", { name: "책갈피 꽂기" }),
  ];
  for (const control of compactControls) {
    const box = await control.boundingBox();
    expect(box!.height).toBeCloseTo(32, 0);
    expect(box!.width).toBeGreaterThanOrEqual(43.5);
  }

  for (const name of ["이전 페이지", "다음 페이지", "완독했어요"]) {
    const box = await card.getByRole("button", { name }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(43.5);
    expect(box!.width).toBeGreaterThanOrEqual(43.5);
  }
});

test("number, slider and buttons share one draft and nothing is saved until the bookmark is placed", async ({ page }, info) => {
  await signIn(page, info.project.name);
  await savePage(page, 128);
  await page.goto(`/contents/${WORK}`);

  const slider = page.getByRole("slider", { name: "독서 진도" });
  const number = page.getByLabel("독서 진도 숫자");
  await expect(number).toHaveValue("128");
  await expect(page.getByText(/저장된 책갈피 · 128쪽 · 40%/)).toBeVisible();

  await slider.fill("200");
  await expect(number).toHaveValue("200");
  await number.fill("64");
  await expect(slider).toHaveValue("64");
  await page.getByRole("button", { name: "다음 페이지" }).click();
  await expect(number).toHaveValue("65");
  await shot(page, "draft", info.project.name);

  // Nothing was saved yet, neither on the server nor after a reload.
  expect(await savedProgress(page)).toMatchObject({ currentPage: 128, currentPercent: 40 });
  await page.reload();
  await expect(number).toHaveValue("128");

  await slider.fill("200");
  await page.getByRole("button", { name: "책갈피 꽂기" }).click();
  await expect(page.getByText("책갈피를 꽂았어요")).toBeVisible();
  await expect(page.getByText(/저장된 책갈피 · 200쪽 · 62%/)).toBeVisible();
  expect(await savedProgress(page)).toMatchObject({ currentPage: 200, currentPercent: 62 });
  await page.reload();
  await expect(number).toHaveValue("200");
});

test("a swipe on the card changes the draft but never the saved bookmark", async ({ page }, info) => {
  await signIn(page, info.project.name);
  await savePage(page, 128);
  await page.goto(`/contents/${WORK}`);
  const stage = page.getByRole("group", { name: "좌우로 밀어 독서 진도 변경" });
  const box = (await stage.boundingBox())!;
  const y = box.y + box.height / 4;

  await page.mouse.move(box.x + box.width - 20, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 60, y, { steps: 4 });
  await page.mouse.move(box.x + box.width - 100, y, { steps: 4 });
  await expect(page.getByRole("slider")).toHaveValue("148");
  await expect(page.getByTestId("sheets").locator(".leaf").first()).toBeAttached();
  await page.mouse.up();

  expect(await savedProgress(page)).toMatchObject({ currentPage: 128 });
});

test("page layers are skipped when the reader prefers reduced motion", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, info.project.name);
  await page.goto(`/contents/${WORK}`);
  await page.getByRole("slider").fill("250");
  await expect(page.getByLabel("독서 진도 숫자")).toHaveValue("250");
  await expect(page.getByTestId("sheets").locator(".leaf")).toHaveCount(0);
});

test("switching editions starts from zero without converting pages", async ({ page }, info) => {
  await signIn(page, info.project.name);
  await savePage(page, 128);
  await page.goto(`/contents/${WORK}`);
  await page.getByRole("combobox", { name: "읽는 판본" }).selectOption({ label: "전자책 · English" });
  await expect(page.getByRole("slider")).toHaveValue("0");
  await expect(page.getByText(/자동으로 옮기지 않아요/)).toBeVisible();
  await shot(page, "edition", info.project.name);
  expect(await savedProgress(page)).toMatchObject({ currentPage: 128 });
});

test("shows the English UI and has no detectable accessibility violations", async ({ page, context }, info) => {
  await signIn(page, info.project.name);
  await savePage(page, 128);
  await page.goto(`/contents/${WORK}`);
  const ko = await new AxeBuilder({ page }).analyze();
  expect(ko.violations, JSON.stringify(ko.violations.map((v) => v.id))).toEqual([]);

  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: "http://localhost:3200" }]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Place bookmark" })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Reading progress" })).toBeVisible();
  await shot(page, "english", info.project.name);
  const en = await new AxeBuilder({ page }).analyze();
  expect(en.violations, JSON.stringify(en.violations.map((v) => v.id))).toEqual([]);
});
