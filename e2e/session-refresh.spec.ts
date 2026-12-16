// U03 로그인 자동 갱신(2026-12-16): 로그인 뒤 접근 토큰 만료 시간(1시간)보다 오래 기다린 다음 화면을 다시 불러
// 로그인이 유지되고 인증 쿠키가 새 값으로 바뀌는지 본다. 65분이 걸리므로 E2E_LONG=1일 때만 돈다.
// 실행: E2E_LONG=1 npx playwright test e2e/session-refresh.spec.ts
import { test, expect } from "@playwright/test";

const WAIT_MIN = Number(process.env.E2E_WAIT_MIN ?? 65);

test("U03 접근 토큰 만료 뒤 로그인 유지", async ({ browser }) => {
  test.skip(process.env.E2E_LONG !== "1", "E2E_LONG=1일 때만 실행");
  test.setTimeout((WAIT_MIN + 10) * 60_000);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("이메일").fill(process.env.E2E_CLIENT_EMAIL!);
  await page.getByLabel("비밀번호").fill(process.env.E2E_CLIENT_PASSWORD!);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("link", { name: "내 프로젝트" })).toBeVisible();
  const authCookie = async () => (await ctx.cookies()).filter((c) => c.name.includes("auth-token")).map((c) => c.value).join("");
  const before = await authCookie();
  console.log(`로그인 ${new Date().toISOString()}, ${WAIT_MIN}분 대기`);
  await page.waitForTimeout(WAIT_MIN * 60_000);
  await page.goto("/me/projects");
  console.log(`다시 불러옴 ${new Date().toISOString()}, 주소 ${new URL(page.url()).pathname}`);
  await expect(page).toHaveURL(/\/me\/projects/);
  await expect(page.getByRole("link", { name: "내 프로젝트" })).toBeVisible();
  const after = await authCookie();
  console.log(`인증 쿠키 바뀜: ${before !== after}`);
  expect(after).not.toBe(before);
});
