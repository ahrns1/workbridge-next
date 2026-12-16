// U04 같은 이메일 계정 연결 위험(2026-12-16): Supabase는 같은 이메일의 Google 로그인과 이메일 계정을 자동 연결하고,
// 연결할 때 확인되지 않은 identity를 지운다(공식 문서 auth-identity-linking). 이 방어는 이메일 확인이 필수일 때만 성립한다.
// 그래서 인증 서버 공개 설정에서 이메일 자동 확인이 꺼져 있는지와 로그인 수단을 확인한다. Google 화면 자체는 자동화하지 않는다.
import { test, expect } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

test("U04 이메일 확인 필수, 로그인 수단은 Google과 이메일", async ({ request }) => {
  const res = await request.get(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
  });
  expect(res.ok()).toBe(true);
  const s = await res.json();
  expect(s.mailer_autoconfirm).toBe(false);
  expect(s.external.google).toBe(true);
  expect(s.external.email).toBe(true);
});
