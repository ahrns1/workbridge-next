// RFP 답변 칸 191 "승인은 됐는데 DB 반영이 안 되면 토스 테스트 결제를 취소한다"의 실제 동작 결과(2026-12-17).
// 1만 원 토스 테스트 주문을 만들고, 그 주문 하나에만 반영 실패(check_violation)를 일으키는 임시 트리거를 건다.
// 사람이 결제창에서 테스트 결제를 끝내면, 서버 함수가 토스 승인 → DB 반영 실패 → 토스 취소 API를 실제로 부른다.
// 임시 트리거는 시험이 끝나면(성공, 실패 모두) 지운다. 결과: public/rfp/media/S49.png
// 실행: npx playwright test -c playwright.demo.config.ts rfp-refund --headed
// 정리: npx supabase db query --remote --yes -f supabase/tests/e2e_acceptance_cleanup.sql
import { test, expect, type Browser, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};
const STAMP = new Date().toISOString().slice(5, 19).replace(/[-:T]/g, "");
function sqlJson(query: string): Record<string, unknown>[] {
  const out = execFileSync("npx", ["supabase", "db", "query", "--remote", "--yes", "--output-format", "json", query], { encoding: "utf8" });
  const j = JSON.parse(out.slice(out.indexOf("{")));
  return (j.rows ?? j.result ?? j.data ?? []) as Record<string, unknown>[];
}
async function newPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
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
const kstDate = (d: number) => new Date(Date.now() + 9 * 3600_000 + d * 86400_000).toISOString().slice(0, 10);
const DROP = "drop trigger if exists rfp_fault_191 on public.payments; drop function if exists public.rfp_fault_191();";

test("191 승인 뒤 반영 실패: 토스 테스트 결제를 실제로 취소", async ({ browser }) => {
  test.setTimeout(30 * 60_000);
  const client = await newPage(browser);
  const free = await newPage(browser);
  await login(client, env("E2E_CLIENT_EMAIL"), env("E2E_CLIENT_PASSWORD"));
  await login(free, env("E2E_FREE1_EMAIL"), env("E2E_FREE1_PASSWORD"));
  const title = `E2E-${STAMP}-REFUND`;
  await client.goto("/projects/new");
  await client.getByLabel("제목 (필수)").fill(title);
  await client.getByRole("radio", { name: "웹 개발" }).check();
  await client.getByLabel("설명 (필수)").fill("결제 취소 경로 시험용 프로젝트입니다. 시험 뒤 지웁니다.");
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
  await free.getByLabel("자기소개").fill("결제 취소 경로 시험용 지원서입니다.");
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
  await client.bringToFront();
  await client.getByRole("button", { name: /결제하기$/ }).click();
  const toss = client.frameLocator('iframe[src*="payment-gateway-sandbox.tosspayments.com"]').first();
  await expect(toss.getByText("실제 결제가 안되는 테스트입니다")).toBeVisible({ timeout: 60_000 });
  await expect(toss.getByText("10,000원").first()).toBeVisible();
  const order = String(sqlJson(`select p.order_id from public.payments p join public.contracts c on c.id = p.contract_id join public.projects j on j.id = c.project_id where j.title = '${title}' and p.status = 'ready'`)[0].order_id);
  console.log(`주문 ${order}, 금액 10000. 이 주문 하나에만 반영 실패 트리거를 건다.`);
  sqlJson(`create or replace function public.rfp_fault_191() returns trigger language plpgsql as $f$ begin
      if old.order_id = '${order}' and new.status = 'done' then
        raise exception 'rfp 191 test: forced apply failure for one test order' using errcode = 'check_violation';
      end if; return new; end $f$;
    create trigger rfp_fault_191 before update on public.payments for each row execute function public.rfp_fault_191();`);
  try {
    console.log(">>> 사람 차례: 열린 브라우저의 토스 결제창에서 결제를 끝내 주세요(테스트, 실제 돈 안 나감). 최대 20분 기다립니다.");
    await client.waitForURL((u) => u.searchParams.has("error") || u.searchParams.get("done") === "paid", { timeout: 20 * 60_000 });
    const back = new URL(client.url());
    console.log(`결제 뒤 이동한 주소 ${back.pathname}${back.search}`);
    await client.waitForTimeout(1500);
    await client.screenshot({ path: "public/rfp/media/S49.png" });
    console.log("[캡처] S49.png");
    const row = sqlJson(`select p.status, p.payment_key is not null as has_key, p.approved_at::text, p.updated_at::text, c.status cstatus from public.payments p join public.contracts c on c.id = p.contract_id where p.order_id = '${order}'`)[0];
    console.log(`DB: 주문 상태 ${row.status}, 토스 결제 키 기록 ${row.has_key}, approved_at ${row.approved_at}, 바뀐 시각 ${row.updated_at}, 계약 ${row.cstatus}`);
    expect(back.searchParams.get("error")).toBe("refunded");
    expect(row.status).toBe("cancelled");
    expect(row.has_key).toBe(true);
  } finally {
    sqlJson(DROP);
    const left = sqlJson(`select count(*) n from pg_trigger where tgname = 'rfp_fault_191'`)[0];
    console.log(`임시 트리거 지움(남은 수 ${left.n})`);
  }
});
