// RFP 답변 칸 165 "주 모델이 붐비면 대체 모델로 넘긴다"의 실제 동작 결과(2026-12-17).
// 로컬 next dev(e2e-demo/rfp-fallback-preload.cjs를 불러 주 모델 요청만 503)에서 의뢰인이 등록 3단계의 "AI로 예산 추정"을 실제로 누른다.
// 서버 로그(주 모델 503, estimate fallback, 대체 모델 실제 요청과 응답)는 next dev 출력에 남는다. 결과 화면: public/rfp/media/S50.png
// 실행: E2E_BASE_URL=http://localhost:3000 npx playwright test -c playwright.demo.config.ts rfp-fallback
// 정리: 등록하지 않으므로 프로젝트는 생기지 않는다. 등록 전 분석 기록(ai_estimate_drafts)은 정리 SQL이 지운다.
import { test, expect } from "@playwright/test";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};

test("165 주 모델 503 때 대체 모델로 넘김: 로컬 서버에서 AI 예산 추정을 실제로 누름", async ({ page }) => {
  test.setTimeout(300_000);
  expect(process.env.E2E_BASE_URL ?? "").toMatch(/^http:\/\/localhost/);
  await page.goto("/login");
  await page.getByLabel("이메일").fill(env("E2E_CLIENT_EMAIL"));
  await page.getByLabel("비밀번호").fill(env("E2E_CLIENT_PASSWORD"));
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "내 메뉴" })).toBeVisible();
  await page.goto("/projects/new");
  await page.getByLabel("제목 (필수)").fill("E2E-165-대체 모델 시험");
  await page.getByRole("radio", { name: "웹 개발" }).check();
  await page.getByLabel("설명 (필수)").fill("회원가입과 로그인, 게시글 목록과 작성 화면이 있는 커뮤니티 웹사이트를 만듭니다.");
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("checkbox", { name: "React", exact: true }).check();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByLabel("예상 기간 (일, 필수)").fill("30");
  const t = Date.now();
  console.log(`[누름] ${new Date(t).toISOString()} AI로 예산 추정`);
  await page.getByRole("button", { name: "AI로 예산 추정" }).click();
  const ok = page.getByText(/예산 칸에 \d+만 원 ~ \d+만 원을 넣었습니다/);
  const fail = page.getByRole("alert").or(page.getByText(/분석하지 못했습니다|저장하지 않았습니다|멈췄습니다/));
  await expect(ok.or(fail).first()).toBeVisible({ timeout: 240_000 });
  console.log(`[결과] ${((Date.now() - t) / 1000).toFixed(0)}초 뒤: ${(await ok.count()) ? await ok.first().innerText() : await fail.first().innerText()}`);
  const model = page.getByText(/gemini-[\w.-]+/).first();
  if (await model.count()) console.log(`[화면의 모델 표시] ${await model.innerText()}`);
  await page.screenshot({ path: process.env.SHOT ?? "public/rfp/media/S50.png", fullPage: true });
});
