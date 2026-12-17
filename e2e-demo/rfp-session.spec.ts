// RFP 답변 페이지의 "접근 토큰 만료 뒤 로그인 유지" 칸에 붙일 실제 화면 캡처(2026-12-17).
// e2e/session-refresh.spec.ts(U03)와 같은 순서로 돌고, 로그인 직후와 토큰 만료 뒤 다시 부른 화면을 찍는다.
// 화면 위쪽 띠의 시각은 그 순간 브라우저 쿠키에서 읽은 실제 값이다(촬영 때 더한 표시, 앱 화면 글자는 바꾸지 않는다).
// 결과: public/rfp/media/S40.png(로그인 직후), S41.png(만료 뒤 다시 부름). 약 1시간 걸린다.
// 실행: npx playwright test -c playwright.demo.config.ts rfp-session
import { test, expect, type BrowserContext, type Page } from "@playwright/test";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};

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

const kst = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().replace("T", " ").slice(0, 19) + " KST";

async function stamp(page: Page, text: string) {
  await page.evaluate((t) => {
    document.getElementById("shot-stamp")?.remove();
    const st = document.createElement("style");
    st.textContent = "input[type=email],input[name=email],[data-demo-mask]{filter:blur(6px)}";
    document.head.appendChild(st);
    const d = document.createElement("div");
    d.id = "shot-stamp";
    d.textContent = t;
    d.setAttribute("style", "position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#202124;color:#fff;font:600 14px/1.6 monospace;padding:6px 12px");
    document.body.appendChild(d);
  }, text);
}

test("U03 화면: 접근 토큰 만료 뒤 다시 불러도 로그인 유지", async ({ browser }) => {
  test.setTimeout(80 * 60_000);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("이메일").fill(env("E2E_CLIENT_EMAIL"));
  await page.getByLabel("비밀번호").fill(env("E2E_CLIENT_PASSWORD"));
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("link", { name: "내 프로젝트" })).toBeVisible();
  await page.goto("/me/projects");
  await expect(page.getByRole("link", { name: "내 프로젝트" })).toBeVisible();
  const before = await sessionExpiresAt(ctx);
  console.log(`로그인 화면 촬영 ${kst(Date.now())}, 쿠키 접근 토큰 만료 ${kst(before * 1000)}`);
  await stamp(page, `로그인 직후 | 촬영 ${kst(Date.now())} | 쿠키의 접근 토큰 만료 시각 ${kst(before * 1000)}`);
  await page.screenshot({ path: "public/rfp/media/S40.png" });

  await page.goto("about:blank");
  const waitMs = Math.max(0, before * 1000 - Date.now()) + 90_000;
  console.log(`빈 페이지에서 ${Math.round(waitMs / 60000)}분 대기(브라우저 쪽 자동 갱신 없음)`);
  await page.waitForTimeout(waitMs);

  await page.goto("/me/projects");
  await expect(page).toHaveURL(/\/me\/projects/);
  await expect(page.getByRole("link", { name: "내 프로젝트" })).toBeVisible();
  const after = await sessionExpiresAt(ctx);
  console.log(`다시 불러옴 ${kst(Date.now())}, 주소 ${new URL(page.url()).pathname}, 새 접근 토큰 만료 ${kst(after * 1000)}`);
  await stamp(page, `만료 뒤 다시 부름 | 촬영 ${kst(Date.now())} | 처음 토큰 만료 ${kst(before * 1000)} 지남 | 새 토큰 만료 ${kst(after * 1000)}`);
  await page.screenshot({ path: "public/rfp/media/S41.png" });
  expect(after).toBeGreaterThan(before);
  expect(Date.now()).toBeGreaterThan(before * 1000);
});
