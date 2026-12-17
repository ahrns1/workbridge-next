// RFP 답변 칸 165 "주 모델이 붐비면 대체 모델로 넘긴다"의 실제 동작 결과(2026-12-17).
// 로컬 next dev(e2e-demo/rfp-fallback-preload.cjs를 불러 주 모델 요청만 503)에서 의뢰인이 시험 프로젝트를 등록하고 상세의 "AI로 단가 분석하기"를 실제로 누른다.
// 서버 로그(주 모델 503, estimate fallback, 대체 모델 실제 요청과 응답)는 next dev 출력에 남는다. 결과 화면: public/rfp/media/S50.png
// 실행: E2E_BASE_URL=http://localhost:3000 npx playwright test -c playwright.demo.config.ts rfp-fallback
// 정리: npx supabase db query --remote --yes -f supabase/tests/e2e_acceptance_cleanup.sql (E2E- 프로젝트와 그 분석 기록을 지운다)
import { test, expect } from "@playwright/test";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};

test("165 주 모델 503 때 대체 모델로 넘김: 로컬 서버에서 AI 단가 분석을 실제로 누름", async ({ page }) => {
  test.setTimeout(300_000);
  expect(process.env.E2E_BASE_URL ?? "").toMatch(/^http:\/\/localhost/);
  await page.goto("/login");
  await page.getByLabel("이메일").fill(env("E2E_CLIENT_EMAIL"));
  await page.getByLabel("비밀번호").fill(env("E2E_CLIENT_PASSWORD"));
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "내 메뉴" })).toBeVisible();
  // 등록 전 분석은 의뢰인마다 하루 5회라 막혀 있다. 프로젝트를 등록한 뒤 상세의 AI 단가 분석(프로젝트마다 하루 5회)을 쓴다. 두 경로 모두 같은 analyze()를 부른다.
  const title = `E2E-${new Date().toISOString().slice(5, 19).replace(/[-:T]/g, "")}-165 대체 모델 시험`;
  await page.goto("/projects/new");
  await page.getByLabel("제목 (필수)").fill(title);
  await page.getByRole("radio", { name: "웹 개발" }).check();
  await page.getByLabel("설명 (필수)").fill("회원가입과 로그인, 게시글 목록과 작성 화면이 있는 커뮤니티 웹사이트를 만듭니다.");
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("checkbox", { name: "React", exact: true }).check();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByLabel("예상 기간 (일, 필수)").fill("30");
  await page.getByLabel("최소 예산 (만 원, 필수)").fill("100");
  await page.getByLabel("최대 예산 (만 원, 필수)").fill("200");
  await page.getByLabel("모집 마감일 (필수)").fill(new Date(Date.now() + 9 * 3600_000 + 5 * 86400_000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "등록하기" }).click();
  await expect(page.getByText("프로젝트를 등록했습니다.")).toBeVisible();
  const pid = new URL(page.url()).pathname.split("/")[2];
  await page.goto(`/projects/${pid}/estimate`);
  const t = Date.now();
  console.log(`[누름] ${new Date(t).toISOString()} AI로 단가 분석하기 (프로젝트 ${title})`);
  await page.getByRole("button", { name: "AI로 단가 분석하기" }).click();
  const report = page.getByRole("heading", { name: "분석 리포트" });
  const fail = page.getByText(/분석하지 못했습니다|저장하지 않았습니다|멈췄습니다|하루 \d+번/);
  await expect(report.or(fail).first()).toBeVisible({ timeout: 240_000 });
  if (await report.count()) {
    const meta = await report.locator("xpath=following-sibling::span[1]").innerText();
    console.log(`[결과] ${((Date.now() - t) / 1000).toFixed(0)}초 뒤 분석 리포트 표시. 시각과 모델: ${meta}`);
  } else console.log(`[결과] ${((Date.now() - t) / 1000).toFixed(0)}초 뒤 오류: ${await fail.first().innerText()}`);
  await page.screenshot({ path: process.env.SHOT ?? "public/rfp/media/S50.png", fullPage: true });
});
