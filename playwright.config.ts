// 배포 주소 화면 자동 시험(2026-12-16). 계정은 .env.test.local(git 제외)에서 읽는다.
// 실행: npx playwright test
import { defineConfig } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";

if (existsSync(".env.test.local")) {
  for (const line of readFileSync(".env.test.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "https://workbridge-next.vercel.app",
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    trace: "retain-on-failure",
  },
});
