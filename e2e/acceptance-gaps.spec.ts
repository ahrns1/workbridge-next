// 수용 기준 8.1과 8.2 판정표의 빈틈 3개를 배포 주소에서 화면으로 시험한다(2026-12-17).
// G1 8.1-3 화면 삭제, G2 8.1-4 필터 5종 각각, G3 8.1-8과 8.2-6 새 계정 하나로 가입부터 결제창 열림까지.
// 계정: 시험 의뢰인(.env.test.local)과 이번 회차에 화면에서 새로 가입하는 프리랜서.
// 새 계정의 확인 메일 링크 누르기만 DB에서 email_confirmed_at을 채워 대신한다(실제 메일 링크는 사람 시험 H05에서 확인).
// 정리: 시험 뒤 supabase/tests/e2e_acceptance_cleanup.sql로 이번 회차 데이터와 새 계정을 지운다.
import { test, expect, type Browser, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};
const CLIENT = { email: env("E2E_CLIENT_EMAIL"), password: env("E2E_CLIENT_PASSWORD"), name: "시험의뢰인" };
const FREE1 = { email: env("E2E_FREE1_EMAIL"), password: env("E2E_FREE1_PASSWORD"), name: "시험프리랜서1" };
const STAMP = new Date().toISOString().slice(5, 19).replace(/[-:T]/g, "");
const RUN = `E2E-${STAMP}`;
const NEW = {
  email: `wb-e2e-new-${STAMP}@example.com`,
  password: `Wb!${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 6)}`,
  name: `새가입자${STAMP.slice(-4)}`,
};

function sql(query: string) {
  execFileSync("npx", ["supabase", "db", "query", "--remote", "--yes", query], { stdio: "pipe" });
}

async function login(browser: Browser, email: string, password: string): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "내 메뉴" })).toBeVisible();
  return page;
}

function kstDate(daysAhead: number): string {
  return new Date(Date.now() + 9 * 3600_000 + daysAhead * 86400_000).toISOString().slice(0, 10);
}

async function createProject(client: Page, label: string, budget: [number, number] = [100, 200]) {
  const title = `${RUN}-${label}`;
  await client.goto("/projects/new");
  await client.getByLabel("제목 (필수)").fill(title);
  await client.getByRole("radio", { name: "웹 개발" }).check();
  await client.getByLabel("설명 (필수)").fill("자동 시험용 프로젝트입니다. 시험이 끝나면 지웁니다.");
  await client.getByRole("button", { name: "다음" }).click();
  await client.getByRole("checkbox", { name: "React", exact: true }).check();
  await client.getByRole("button", { name: "다음" }).click();
  await client.getByLabel("예상 기간 (일, 필수)").fill("10");
  await client.getByLabel("최소 예산 (만 원, 필수)").fill(String(budget[0]));
  await client.getByLabel("최대 예산 (만 원, 필수)").fill(String(budget[1]));
  await client.getByLabel("모집 마감일 (필수)").fill(kstDate(5));
  await client.getByRole("button", { name: "등록하기" }).click();
  await expect(client.getByText("프로젝트를 등록했습니다.")).toBeVisible();
  return { id: new URL(client.url()).pathname.split("/")[2], title };
}

async function apply(free: Page, projectId: string, price = "150") {
  await free.goto(`/projects/${projectId}`);
  await free.getByRole("link", { name: "지원하기" }).click();
  await free.getByLabel("자기소개").fill("자동 시험 지원서입니다.");
  await free.getByLabel("예상 단가(만 원)").fill(price);
  await free.getByLabel("예상 기간(일)").fill("10");
  await free.getByRole("button", { name: "지원서 제출" }).click();
  await free.waitForURL(/\/me\/applications/);
}

async function expectNotice(page: Page, title: string, message: string) {
  await page.goto("/notifications");
  await expect(page.locator("li").filter({ hasText: title }).filter({ hasText: message }).first()).toBeVisible();
}

async function expectApplicationStatus(page: Page, title: string, status: string) {
  await page.goto("/me/applications");
  await expect(page.locator("li").filter({ hasText: title }).getByTestId("application-status")).toHaveText(status);
}

async function openContract(page: Page, title: string) {
  await page.goto("/me/contracts");
  await page.getByRole("link").filter({ hasText: title }).click();
  await page.waitForURL(/\/contracts\//);
}

test.describe.serial("수용 기준 빈틈 3개", () => {
  let client: Page, free1: Page;

  test.beforeAll(async ({ browser }) => {
    client = await login(browser, CLIENT.email, CLIENT.password);
    free1 = await login(browser, FREE1.email, FREE1.password);
  });

  test("G1 8.1-3 화면 삭제: 목록과 검색에서 사라지고, 남은 지원은 종료", async ({ browser }) => {
    const p = await createProject(client, "G1");
    await apply(free1, p.id);
    // 이번 지원의 항목 id를 삭제 전에 잡아 둔다(삭제 뒤에는 제목이 "삭제된 프로젝트"로 바뀐다).
    await free1.goto("/me/applications");
    const appItemId = await free1.locator("li").filter({ hasText: p.title }).getAttribute("id");
    expect(appItemId).toMatch(/^application-/);
    await client.goto(`/projects/${p.id}`);
    await client.getByRole("button", { name: "삭제", exact: true }).click(); // 확인 창은 login()에서 수락
    await client.waitForURL(/\/projects\?.*deleted/);
    await expect(client.getByText("프로젝트를 삭제했습니다.")).toBeVisible();
    // 소유자: 상세에 "삭제된 프로젝트입니다."
    await client.goto(`/projects/${p.id}`);
    await expect(client.getByText("삭제된 프로젝트입니다.")).toBeVisible();
    // 다른 사람과 비로그인: 상세는 찾을 수 없음, 검색 결과 0
    await free1.goto(`/projects/${p.id}`);
    await expect(free1.getByRole("heading", { name: "페이지를 찾을 수 없습니다" })).toBeVisible();
    const anon = await (await browser.newContext()).newPage();
    await anon.goto(`/projects?q=${encodeURIComponent(p.title)}`);
    await expect(anon.getByText("조건에 맞는 프로젝트가 없습니다.")).toBeVisible();
    await anon.goto(`/projects/${p.id}`);
    await expect(anon.getByRole("heading", { name: "페이지를 찾을 수 없습니다" })).toBeVisible();
    // 지원자: 제목 대신 "삭제된 프로젝트"로 보이고, 대기 지원은 모집 마감으로 종료(항목 id로 고정)
    await free1.goto("/me/applications");
    await expect(free1.getByText(p.title)).toHaveCount(0);
    const item = free1.locator(`li[id="${appItemId}"]`);
    await expect(item.getByText("삭제된 프로젝트")).toBeVisible();
    await expect(item.getByTestId("application-status")).toHaveText("모집 마감으로 종료");
  });

  test("G2 8.1-4 필터 5종: 필터마다 맞는 값은 보이고 어긋난 값은 안 보임", async ({ browser }) => {
    const p = await createProject(client, "G2"); // 웹 개발, React, 100~200만 원, 마감 +5일, 모집 중
    const anon = await (await browser.newContext()).newPage();

    async function check(set: (pg: Page) => Promise<void>, visible: boolean) {
      await anon.goto("/projects");
      await anon.getByRole("searchbox").or(anon.getByPlaceholder("제목이나 설명으로 찾기")).first().fill(p.title);
      await anon.getByText("필터", { exact: true }).click();
      await set(anon);
      await anon.getByRole("button", { name: "필터 적용" }).click();
      await anon.waitForURL(/\/projects\?/);
      if (visible) await expect(anon.getByRole("link").filter({ hasText: p.title }).first()).toBeVisible();
      else await expect(anon.getByText("조건에 맞는 프로젝트가 없습니다.")).toBeVisible();
    }

    // 1 카테고리
    await check((pg) => pg.getByLabel("카테고리").selectOption("웹 개발").then(() => {}), true);
    await check((pg) => pg.getByLabel("카테고리").selectOption("디자인").then(() => {}), false);
    // 2 예산 범위(구간이 겹치면 보임)
    await check((pg) => pg.getByLabel("예산 최소 (만 원)").fill("150"), true);
    await check((pg) => pg.getByLabel("예산 최소 (만 원)").fill("300"), false);
    await check((pg) => pg.getByLabel("예산 최대 (만 원)").fill("150"), true);
    await check((pg) => pg.getByLabel("예산 최대 (만 원)").fill("50"), false);
    // 3 기술 스택(하나라도 맞으면 보임)
    await check((pg) => pg.getByRole("checkbox", { name: "React", exact: true }).check(), true);
    await check((pg) => pg.getByRole("checkbox", { name: "Figma", exact: true }).check(), false);
    // 4 마감일(이 날까지 마감)
    await check((pg) => pg.getByLabel("이 날까지 마감").fill(kstDate(10)), true);
    await check((pg) => pg.getByLabel("이 날까지 마감").fill(kstDate(2)), false);
    // 5 모집 상태
    await check((pg) => pg.getByLabel("모집 상태").selectOption({ label: "모집 중" }).then(() => {}), true);
    await check((pg) => pg.getByLabel("모집 상태").selectOption({ label: "모집 마감" }).then(() => {}), false);
  });

  test("G3 8.1-8과 8.2-6: 새 계정 가입부터 지원, 알림, 수락, 계약, 양측 서명, 결제창 열림까지", async ({ browser }) => {
    test.setTimeout(600_000);
    // 1 화면에서 가입
    const ctx = await browser.newContext();
    const me = await ctx.newPage();
    me.on("dialog", (d) => d.accept());
    await me.goto("/signup");
    await me.getByLabel("이름").fill(NEW.name);
    await me.getByLabel("이메일").fill(NEW.email);
    await me.getByLabel("비밀번호 (8자 이상)").fill(NEW.password);
    await me.getByRole("button").filter({ hasText: "가입" }).first().click();
    await expect(me.getByText(`${NEW.email}로 확인 메일을 보냈습니다.`)).toBeVisible();
    // 2 확인 메일 링크 누르기를 DB로 대신
    sql(`update auth.users set email_confirmed_at = now() where email = '${NEW.email}' and email_confirmed_at is null`);
    // 3 로그인, 역할 선택, 프로필
    await me.goto("/login");
    await me.getByLabel("이메일").fill(NEW.email);
    await me.getByLabel("비밀번호").fill(NEW.password);
    await me.getByRole("button", { name: "로그인", exact: true }).click();
    await me.waitForURL(/\/onboarding\/role/);
    await me.getByRole("button", { name: /^프리랜서/ }).click();
    await me.waitForURL(/\/me\/profile/);
    await me.getByRole("checkbox", { name: "웹 개발", exact: true }).check();
    await me.getByRole("checkbox", { name: "React", exact: true }).check();
    await me.getByLabel("경력 연수 (필수)").fill("3");
    await me.getByLabel("시간당 단가, 원 (필수)").fill("30000");
    await me.getByRole("button", { name: /^저장/ }).click();
    await expect(me.getByRole("navigation", { name: "내 메뉴" })).toBeVisible();

    // 4 지원, 의뢰인 새 지원 알림, 수락, 새 계정 수락 알림 (8.1-8)
    const p = await createProject(client, "G3", [5, 10]);
    await apply(me, p.id, "5");
    await expectNotice(client, p.title, "새 지원자가 있습니다.");
    await client.goto(`/me/projects/${p.id}`);
    await client.locator("li").filter({ hasText: NEW.name }).getByRole("button", { name: "수락" }).click();
    await expect(client.getByText("거래 단계: 계약 대기")).toBeVisible();
    await expectNotice(me, p.title, "지원이 수락되었습니다.");
    await expectApplicationStatus(me, p.title, "수락됨");

    // 5 금액 제시, 동의, 양측 서명 (8.2-6 계약)
    await openContract(client, p.title);
    await client.getByLabel("합의 금액(만 원)").fill("5");
    await client.getByLabel("작업 기간(일)").fill("10");
    await client.getByRole("button", { name: "이 금액으로 제시" }).click();
    await expect(client.getByText("합의 금액을 제시했습니다.")).toBeVisible();
    await openContract(me, p.title);
    await me.getByRole("button", { name: "동의하고 계약서 만들기" }).click();
    await me.getByRole("button", { name: "계약서에 서명" }).click();
    await expect(me.getByRole("button", { name: "계약서에 서명" })).toHaveCount(0);
    await openContract(client, p.title);
    await client.getByRole("button", { name: "계약서에 서명" }).click();

    // 6 토스 테스트 결제창: 서버가 만든 주문 금액과 상품명으로 열린다.
    // 카드를 고르면 실제 카드사 인증 화면으로 넘어가므로 자동화는 여기서 멈춘다.
    // 결제 승인, 납품, 완료 승인, 양쪽 리뷰는 사람 시험 Q07~Q12와 2026-12-17 화면 시험으로 확인했다.
    await client.getByRole("button", { name: /결제하기$/ }).click();
    const toss = client.frameLocator('iframe[src*="payment-gateway-sandbox.tosspayments.com"]').first();
    await expect(toss.getByText("결제 방법을 선택해주세요")).toBeVisible({ timeout: 60_000 });
    await expect(toss.getByText("50,000원").first()).toBeVisible();
    await expect(toss.getByText(p.title).first()).toBeVisible();
    await expect(toss.getByText("실제 결제가 안되는 테스트입니다")).toBeVisible();
  });
});
