// 2026-12-16 피드백 반영 화면 시험: 한국어 404, 범위 밖 쪽 번호, 상세 탭 제목, 좁은 화면 머리글,
// 의뢰인 메뉴의 북마크 제외, 등록 3단계(일정과 예산)의 AI 예산 추정. 배포 주소에서 시험 전용 의뢰인 계정으로 누른다.
// AI 예산 추정은 실제 AI를 1번 부른다(의뢰인당 하루 5번 상한 안). 저장되는 것은 프로젝트 없는 분석 1행이다.
import { test, expect, type Page } from "@playwright/test";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(env("E2E_CLIENT_EMAIL"));
  await page.getByLabel("비밀번호").fill(env("E2E_CLIENT_PASSWORD"));
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test("없는 주소는 한국어 404와 프로젝트 찾기 버튼", async ({ page }) => {
  const res = await page.goto("/no-such-page-feedback");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "페이지를 찾을 수 없습니다" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "프로젝트 찾기" })).toBeVisible();
});

test("결과보다 큰 쪽 번호는 오류가 아니라 빈 목록 안내", async ({ page }) => {
  await page.goto("/projects?page=99");
  await expect(page.getByText("조건에 맞는 프로젝트가 없습니다.")).toBeVisible();
  await expect(page.getByText("목록을 불러오지 못했습니다.")).toHaveCount(0);
});

test("2쪽 목록이 보인다(시드 11개 이상)", async ({ page }) => {
  await page.goto("/projects?page=2");
  await expect(page.getByText("목록을 불러오지 못했습니다.")).toHaveCount(0);
  await expect(page.locator("main ul li").first()).toBeVisible();
});

test("상세 탭 제목에 프로젝트 제목", async ({ page }) => {
  // 다른 시험이 만든 E2E 프로젝트가 1쪽을 채울 수 있어 시연 프로젝트로 거른다.
  await page.goto("/projects?q=%EC%8B%9C%EC%97%B0");
  const first = page.locator('main a[href^="/projects/"]').filter({ hasText: "[시연]" }).first();
  const title = (await first.locator("h2, h3").first().textContent())?.trim() ?? "";
  await first.click();
  await expect(page).toHaveTitle(`${title} | 워크브릿지`);
});

test("좁은 화면 머리글: 로고 한 줄, 메뉴 버튼, 의뢰인 메뉴에 북마크 없음", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const logo = page.getByRole("link", { name: "워크브릿지", exact: true });
  const box = await logo.boundingBox();
  expect(box && box.height < 30).toBeTruthy();
  // 읽지 않은 알림이 있으면 버튼 글자가 "메뉴 N"이다.
  await page.locator("summary", { hasText: "메뉴" }).click();
  const menu = page.getByRole("navigation", { name: "내 메뉴(좁은 화면)" });
  await expect(menu.getByRole("link", { name: "결제 내역" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "로그아웃" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "북마크" })).toHaveCount(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});

test("등록 3단계에서 AI 예산 추정이 예산 칸을 채운다", async ({ page }) => {
  test.setTimeout(240_000);
  await login(page);
  await page.goto("/projects/new");
  await page.getByLabel("제목 (필수)").fill("E2E-AI 예산 추정 시험(저장하지 않음)");
  await page.getByRole("radio", { name: "웹 개발" }).check();
  await page.getByLabel("설명 (필수)").fill("회원가입과 로그인, 게시글 목록과 작성 화면이 있는 커뮤니티 웹사이트를 만듭니다.");
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("checkbox", { name: "React", exact: true }).check();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByLabel("예상 기간 (일, 필수)").fill("30");
  await page.getByRole("button", { name: "AI로 예산 추정" }).click();
  await expect(page.getByText(/예산 칸에 \d+만 원 ~ \d+만 원을 넣었습니다/)).toBeVisible({ timeout: 200_000 });
  const min = Number(await page.getByLabel("최소 예산 (만 원, 필수)").inputValue());
  const max = Number(await page.getByLabel("최대 예산 (만 원, 필수)").inputValue());
  expect(min).toBeGreaterThan(0);
  expect(max).toBeGreaterThanOrEqual(min);
});
