// RFP 기준별 답변 페이지(public/rfp)에 붙일 시연 영상 녹화 전용 설정(2026-12-17).
// 기존 시험 설정(playwright.config.ts)은 바꾸지 않는다.
// 실행: npx playwright test -c playwright.demo.config.ts
// 정리: 녹화 뒤 npx supabase db query --remote --yes -f supabase/tests/e2e_acceptance_cleanup.sql
import { defineConfig } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";

if (existsSync(".env.test.local")) {
  for (const line of readFileSync(".env.test.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

export default defineConfig({
  testDir: "e2e-demo",
  outputDir: "test-results-demo",
  workers: 1,
  timeout: 900_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "https://workbridge-next.vercel.app",
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    viewport: { width: 1280, height: 720 },
    launchOptions: { slowMo: 300 },
  },
});
