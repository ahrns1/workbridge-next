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

// U05 같은 이메일 중복 가입 정책(RFP 3.1.2): 이미 확인된 이메일로 다시 가입하면 세션을 주지 않고
// identity가 빈 가짜 응답만 온다(계정 존재 여부를 숨김). 기존 비밀번호 로그인은 그대로 된다(덮어쓰기 없음).
test("U05 이미 가입된 이메일로 다시 가입하면 세션 없음, 기존 계정 유지", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const email = process.env.E2E_FREE2_EMAIL!;
  const dup = await sb.auth.signUp({ email, password: `Dup-${Date.now()}-x9!` });
  expect(dup.data.session).toBeNull();
  expect(dup.data.user?.identities ?? []).toHaveLength(0);
  const login = await sb.auth.signInWithPassword({ email, password: process.env.E2E_FREE2_PASSWORD! });
  expect(login.error).toBeNull();
  expect(login.data.user?.id).toBe(process.env.E2E_FREE2_ID);
});
