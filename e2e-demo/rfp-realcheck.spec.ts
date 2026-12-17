// RFP 답변 칸 158(추천 기준), 63(로그아웃 뒤 Server Action 재확인), 178(결제 금액 변조 거부)의 실제 동작 결과(2026-12-17).
// 배포 주소와 배포 DB에서 실제로 돌리고, 화면과 DB 값을 출력한다. 결제 금액은 1만 원(사용자 지시: 2만 원 이하).
// 결과: public/rfp/media/S45.png(추천), S46.png(로그아웃 뒤 저장), S47.png(토스 테스트 결제창), S48.png(금액 변조 복귀).
// 정리: npx supabase db query --remote --yes -f supabase/tests/e2e_acceptance_cleanup.sql
// 실행: npx playwright test -c playwright.demo.config.ts rfp-realcheck
import { test, expect, type Browser, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};
const STAMP = new Date().toISOString().slice(5, 19).replace(/[-:T]/g, "");
const OUT = "public/rfp/media";
function sqlJson(query: string): Record<string, unknown>[] {
  const out = execFileSync("npx", ["supabase", "db", "query", "--remote", "--yes", "--output-format", "json", query], { encoding: "utf8" });
  const j = JSON.parse(out.slice(out.indexOf("{")));
  return (j.rows ?? j.result ?? j.data ?? []) as Record<string, unknown>[];
}
async function newPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => {
    const draw = () => {
      if (!document.head || document.getElementById("shot-style")) return;
      const st = document.createElement("style");
      st.id = "shot-style";
      st.textContent = "input[type=email],input[name=email],[data-demo-mask]{filter:blur(6px)}";
      document.head.appendChild(st);
    };
    document.addEventListener("DOMContentLoaded", draw);
  });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  return page;
}
async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "내 메뉴" })).toBeVisible();
}
async function shot(page: Page, id: string) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${id}.png` });
  console.log(`[캡처] ${id}.png ${page.url()}`);
}
const kstDate = (d: number) => new Date(Date.now() + 9 * 3600_000 + d * 86400_000).toISOString().slice(0, 10);

test("158 추천: 상세 화면에 실제로 나온 추천 프로젝트의 카테고리와 기술 스택을 기준 프로젝트와 대조", async ({ browser }) => {
  const anon = await newPage(browser);
  const base = sqlJson(`select id, title, category, skills from public.projects where deleted_at is null and status = 'recruiting' and title not like 'E2E-%' and cardinality(skills) > 0 order by created_at limit 1`)[0];
  console.log(`기준 프로젝트: ${String(base.id).slice(0, 8)} 카테고리 ${base.category} 기술 ${JSON.stringify(base.skills)}`);
  await anon.goto(`/projects/${base.id}`);
  const rec = anon.locator("section", { has: anon.locator("#rec") });
  await rec.scrollIntoViewIfNeeded();
  const ids = await rec.locator('a[href^="/projects/"]').evaluateAll((as) => [...new Set(as.map((a) => (a as HTMLAnchorElement).getAttribute("href")!.split("/")[2]))]);
  console.log(`화면에 나온 추천 ${ids.length}개`);
  expect(ids.length).toBeGreaterThan(0);
  await shot(anon, "S45");
  const rows = sqlJson(`select left(id::text, 8) id, category, skills, category = '${base.category}' as same_category, skills && array[${(base.skills as string[]).map((s) => `'${s.replace(/'/g, "''")}'`).join(",")}]::text[] as shares_skill from public.projects where id in (${ids.map((i) => `'${i}'`).join(",")})`);
  for (const r of rows) console.log(`추천 ${r.id}: 카테고리 ${r.category}(같음 ${r.same_category}), 기술 ${JSON.stringify(r.skills)}(겹침 ${r.shares_skill})`);
  expect(rows.every((r) => r.same_category || r.shares_skill)).toBeTruthy();
});

test("63 로그아웃 뒤 Server Action: 쿠키가 없어진 상태에서 프로필 저장을 누르면 로그인 화면으로 가고 DB는 그대로", async ({ browser }) => {
  const page = await newPage(browser);
  await login(page, env("E2E_FREE1_EMAIL"), env("E2E_FREE1_PASSWORD"));
  await page.goto("/me/profile");
  const uid = String(sqlJson(`select id from auth.users where email = '${env("E2E_FREE1_EMAIL")}'`)[0].id);
  const before = String(sqlJson(`select updated_at::text t from public.profiles where id = '${uid}'`)[0].t);
  await page.context().clearCookies();
  console.log(`쿠키 지움(로그인 세션 없음). 저장 전 profiles.updated_at ${before}`);
  await page.getByRole("button", { name: /^저장/ }).click();
  await page.waitForURL(/\/login/);
  const after = String(sqlJson(`select updated_at::text t from public.profiles where id = '${uid}'`)[0].t);
  console.log(`저장을 누른 뒤 주소 ${new URL(page.url()).pathname}${new URL(page.url()).search}, profiles.updated_at ${after}(같음 ${before === after})`);
  expect(after).toBe(before);
  await shot(page, "S46");
});

test("178 결제 금액 변조: 복귀 주소와 서버 함수에 다른 금액을 보내면 토스 승인 없이 거부", async ({ browser }) => {
  test.setTimeout(10 * 60_000);
  const client = await newPage(browser);
  const free = await newPage(browser);
  await login(client, env("E2E_CLIENT_EMAIL"), env("E2E_CLIENT_PASSWORD"));
  await login(free, env("E2E_FREE1_EMAIL"), env("E2E_FREE1_PASSWORD"));
  const title = `E2E-${STAMP}-AMOUNT`;
  await client.goto("/projects/new");
  await client.getByLabel("제목 (필수)").fill(title);
  await client.getByRole("radio", { name: "웹 개발" }).check();
  await client.getByLabel("설명 (필수)").fill("결제 금액 변조 시험용 프로젝트입니다. 시험 뒤 지웁니다.");
  await client.getByRole("button", { name: "다음" }).click();
  await client.getByRole("checkbox", { name: "React", exact: true }).check();
  await client.getByRole("button", { name: "다음" }).click();
  await client.getByLabel("예상 기간 (일, 필수)").fill("10");
  await client.getByLabel("최소 예산 (만 원, 필수)").fill("1");
  await client.getByLabel("최대 예산 (만 원, 필수)").fill("2");
  await client.getByLabel("모집 마감일 (필수)").fill(kstDate(5));
  await client.getByRole("button", { name: "등록하기" }).click();
  await expect(client.getByText("프로젝트를 등록했습니다.")).toBeVisible();
  const pid = new URL(client.url()).pathname.split("/")[2];
  await free.goto(`/projects/${pid}`);
  await free.getByRole("link", { name: "지원하기" }).click();
  await free.getByLabel("자기소개").fill("결제 금액 변조 시험용 지원서입니다.");
  await free.getByLabel("예상 단가(만 원)").fill("1");
  await free.getByLabel("예상 기간(일)").fill("10");
  await free.getByRole("button", { name: "지원서 제출" }).click();
  await free.waitForURL(/\/me\/applications/);
  await client.goto(`/me/projects/${pid}`);
  await client.locator("li").filter({ hasText: "시험프리랜서1" }).getByRole("button", { name: "수락" }).click();
  await expect(client.getByText("거래 단계: 계약 대기")).toBeVisible();
  const open = async (p: Page) => {
    await p.goto("/me/contracts");
    await p.getByRole("link").filter({ hasText: title }).click();
    await p.waitForURL(/\/contracts\//);
  };
  await open(client);
  await client.getByLabel("합의 금액(만 원)").fill("1");
  await client.getByLabel("작업 기간(일)").fill("10");
  await client.getByRole("button", { name: "이 금액으로 제시" }).click();
  await expect(client.getByText("합의 금액을 제시했습니다.")).toBeVisible();
  await open(free);
  await free.getByRole("button", { name: "동의하고 계약서 만들기" }).click();
  await free.getByRole("button", { name: "계약서에 서명" }).click();
  await expect(free.getByRole("button", { name: "계약서에 서명" })).toHaveCount(0);
  await open(client);
  await client.getByRole("button", { name: "계약서에 서명" }).click();
  await client.getByRole("button", { name: /결제하기$/ }).click();
  const toss = client.frameLocator('iframe[src*="payment-gateway-sandbox.tosspayments.com"]').first();
  await expect(toss.getByText("결제 방법을 선택해주세요")).toBeVisible({ timeout: 60_000 });
  await expect(toss.getByText("실제 결제가 안되는 테스트입니다")).toBeVisible();
  await expect(toss.getByText("10,000원").first()).toBeVisible();
  await shot(client, "S47");

  const pay = sqlJson(`select p.order_id, p.amount, p.status, c.status cstatus, c.agreed_amount from public.payments p join public.contracts c on c.id = p.contract_id join public.projects j on j.id = c.project_id where j.title = '${title}'`)[0];
  console.log(`서버가 만든 주문: 금액 ${pay.amount}, 주문 상태 ${pay.status}, 계약 ${pay.cstatus}, 합의 금액 ${pay.agreed_amount}`);
  const contractUrl = client.url().split("?")[0];
  // (가) 복귀 주소의 금액을 바꿔 부른다.
  await client.goto(`/payments/toss/success?paymentKey=fake-${STAMP}&orderId=${pay.order_id}&amount=100`);
  await client.waitForURL(/error=amount/);
  console.log(`(가) 금액 100원으로 바꾼 복귀 주소 → ${new URL(client.url()).pathname}${new URL(client.url()).search}`);
  await shot(client, "S48");
  // (나) 서버 함수에 직접 다른 금액을 보낸다(로그인한 의뢰인 토큰).
  const token = await client.evaluate(async () => {
    const parts = document.cookie.split("; ").filter((c) => /-auth-token(\.\d+)?=/.test(c)).sort().map((c) => c.split("=").slice(1).join("="));
    let raw = decodeURIComponent(parts.join(""));
    if (raw.startsWith("base64-")) raw = atob(raw.slice(7).replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(raw).access_token as string;
  });
  const res = await client.request.post(`${env("NEXT_PUBLIC_SUPABASE_URL")}/functions/v1/pay-confirm`, {
    headers: { Authorization: `Bearer ${token}`, apikey: env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), "Content-Type": "application/json" },
    data: { orderId: pay.order_id, paymentKey: `fake-${STAMP}`, amount: 100 },
  });
  console.log(`(나) 서버 함수 pay-confirm에 금액 100 → HTTP ${res.status()} ${await res.text()}`);
  expect(res.status()).toBe(400);
  const after = sqlJson(`select p.status, p.payment_key is null no_key, c.status cstatus from public.payments p join public.contracts c on c.id = p.contract_id join public.projects j on j.id = c.project_id where j.title = '${title}'`)[0];
  console.log(`거부 뒤 DB: 주문 상태 ${after.status}, 결제 키 없음 ${after.no_key}, 계약 ${after.cstatus}`);
  expect(after.status).toBe("ready");
  void contractUrl;
});
