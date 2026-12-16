// U03 로그인 자동 갱신(2026-12-16): 서버 쪽 갱신만 본다.
// 로그인한 뒤 빈 페이지(about:blank)로 옮겨 브라우저 쪽 Supabase 클라이언트의 자동 갱신이 돌지 않게 한다.
// 쿠키에 든 접근 토큰 만료 시각(expires_at)이 지난 뒤 화면을 다시 부르면, 서버(proxy)가 갱신 토큰으로 새 세션을 만들어야 한다.
// 판정: 다시 부른 화면이 로그인 상태이고, 쿠키의 expires_at이 처음 값보다 뒤다. 약 1시간 걸려서 E2E_LONG=1일 때만 돈다.
// 실행: E2E_LONG=1 npx playwright test e2e/session-refresh.spec.ts
import { test, expect, type BrowserContext } from "@playwright/test";

async function sessionExpiresAt(ctx: BrowserContext): Promise<number> {
  const parts = (await ctx.cookies())
    .filter((c) => /-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
    .map((c) => c.value);
  let raw = decodeURIComponent(parts.join(""));
  if (raw.startsWith("base64-")) raw = Buffer.from(raw.slice(7), "base64url").toString("utf8");
  const s = JSON.parse(raw) as { expires_at?: number };
  if (!s.expires_at) throw new Error("쿠키에 expires_at 없음");
  return s.expires_at;
}

test("U03 접근 토큰 만료 뒤 서버 쪽 갱신으로 로그인 유지", async ({ browser }) => {
  test.skip(process.env.E2E_LONG !== "1", "E2E_LONG=1일 때만 실행");
  test.setTimeout(80 * 60_000);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("이메일").fill(process.env.E2E_CLIENT_EMAIL!);
  await page.getByLabel("비밀번호").fill(process.env.E2E_CLIENT_PASSWORD!);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("link", { name: "내 프로젝트" })).toBeVisible();
  const before = await sessionExpiresAt(ctx);
  await page.goto("about:blank");
  const waitMs = Math.max(0, before * 1000 - Date.now()) + 90_000;
  console.log(`로그인 ${new Date().toISOString()}, 토큰 만료 ${new Date(before * 1000).toISOString()}, ${Math.round(waitMs / 60000)}분 대기(빈 페이지)`);
  await page.waitForTimeout(waitMs);
  await page.goto("/me/projects");
  console.log(`다시 불러옴 ${new Date().toISOString()}, 주소 ${new URL(page.url()).pathname}`);
  await expect(page).toHaveURL(/\/me\/projects/);
  await expect(page.getByRole("link", { name: "내 프로젝트" })).toBeVisible();
  const after = await sessionExpiresAt(ctx);
  console.log(`토큰 만료 시각: 처음 ${new Date(before * 1000).toISOString()}, 다시 부른 뒤 ${new Date(after * 1000).toISOString()}`);
  expect(after).toBeGreaterThan(before);
});
