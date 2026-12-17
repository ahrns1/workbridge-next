// RFP 기준별 답변 페이지(public/rfp)에 붙일 앱 화면 캡처(2026-12-17).
// 배포 주소에서 시험 전용 계정(의뢰인 1, 프리랜서 2)과 이번 회차에 새로 만드는 의뢰인 계정 1개로 찍는다.
// 이메일 입력 칸과 data-demo-mask 요소는 흐리게 가린다(rfp-demo.spec.ts의 OVERLAY와 같은 규칙).
// 빨간 테두리는 촬영 때 더한 표시다. 화면 글자는 바꾸지 않는다.
// 결과: public/rfp/media/S*.png. 정리: npx supabase db query --remote --yes -f supabase/tests/e2e_acceptance_cleanup.sql
// 실행: npx playwright test -c playwright.demo.config.ts rfp-shots
import { test, expect, type Browser, type Page, type Locator } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};
const ACC = {
  client: { email: env("E2E_CLIENT_EMAIL"), password: env("E2E_CLIENT_PASSWORD"), name: "시험의뢰인" },
  free1: { email: env("E2E_FREE1_EMAIL"), password: env("E2E_FREE1_PASSWORD"), name: "시험프리랜서1" },
  free2: { email: env("E2E_FREE2_EMAIL"), password: env("E2E_FREE2_PASSWORD"), name: "시험프리랜서2" },
};
type Who = keyof typeof ACC;
const STAMP = new Date().toISOString().slice(5, 19).replace(/[-:T]/g, "");
const RUN = `E2E-${STAMP}`;
const NEWC = {
  email: `wb-e2e-new-${STAMP}-c@example.com`,
  password: `Wb!${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 6)}`,
  name: `새의뢰인${STAMP.slice(-4)}`,
};
const OUT = "public/rfp/media";
mkdirSync(OUT, { recursive: true });

function sqlJson(query: string): Record<string, unknown>[] {
  const out = execFileSync("npx", ["supabase", "db", "query", "--remote", "--yes", "--output-format", "json", query], { encoding: "utf8" });
  const j = JSON.parse(out.slice(out.indexOf("{")));
  return (j.rows ?? j.result ?? j.data ?? []) as Record<string, unknown>[];
}
function sql(query: string) {
  execFileSync("npx", ["supabase", "db", "query", "--remote", "--yes", query], { stdio: "pipe" });
}
function kstDate(daysAhead: number): string {
  return new Date(Date.now() + 9 * 3600_000 + daysAhead * 86400_000).toISOString().slice(0, 10);
}

const OVERLAY = () => {
  const draw = () => {
    if (!document.head || document.getElementById("shot-style")) return;
    const st = document.createElement("style");
    st.id = "shot-style";
    st.textContent = `input[type=email],input[name=email],[data-demo-mask]{filter:blur(6px)}
      [data-shot-mark]{outline:3px solid #d93025 !important;outline-offset:3px !important;border-radius:4px}`;
    document.head.appendChild(st);
  };
  document.addEventListener("DOMContentLoaded", draw);
  new MutationObserver(draw).observe(document, { childList: true, subtree: true });
};

async function ctxPage(browser: Browser, width = 1280, height = 800): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(OVERLAY);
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

// 표시할 요소에 빨간 테두리를 두르고 화면 가운데로 옮긴 뒤 보이는 화면을 찍는다.
async function shot(page: Page, id: string, marks: Locator[] = []) {
  for (const m of marks) {
    await m.first().evaluate((el) => el.setAttribute("data-shot-mark", ""));
  }
  if (marks.length) await marks[0].first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${id}.png` });
  for (const m of marks) {
    await m.first().evaluate((el) => el.removeAttribute("data-shot-mark")).catch(() => {});
  }
  console.log(`[캡처] ${id}.png ${page.url()}`);
}

async function createProject(client: Page, label: string, startDays = 0): Promise<{ id: string; title: string }> {
  const title = `${RUN}-${label}`;
  await client.goto("/projects/new");
  await client.getByLabel("제목 (필수)").fill(title);
  await client.getByRole("radio", { name: "웹 개발" }).check();
  await client.getByLabel("설명 (필수)").fill("RFP 답변 증거 캡처용 시험 프로젝트입니다. 캡처 뒤 지웁니다.");
  await client.getByRole("button", { name: "다음" }).click();
  await client.getByRole("checkbox", { name: "React", exact: true }).check();
  await client.getByRole("button", { name: "다음" }).click();
  await client.getByLabel("예상 기간 (일, 필수)").fill("10");
  await client.getByLabel("최소 예산 (만 원, 필수)").fill("100");
  await client.getByLabel("최대 예산 (만 원, 필수)").fill("200");
  if (startDays) await client.getByLabel("모집 시작일 (필수)").fill(kstDate(startDays));
  await client.getByLabel("모집 마감일 (필수)").fill(kstDate(startDays + 5));
  await client.getByRole("button", { name: "등록하기" }).click();
  await expect(client.getByText("프로젝트를 등록했습니다.")).toBeVisible();
  return { id: new URL(client.url()).pathname.split("/")[2], title };
}

async function apply(free: Page, projectId: string) {
  await free.goto(`/projects/${projectId}`);
  await free.getByRole("link", { name: "지원하기" }).click();
  await free.getByLabel("자기소개").fill("증거 캡처용 시험 지원서입니다.");
  await free.getByLabel("예상 단가(만 원)").fill("150");
  await free.getByLabel("예상 기간(일)").fill("10");
  await free.getByRole("button", { name: "지원서 제출" }).click();
  await free.waitForURL(/\/me\/applications/);
}

async function decide(client: Page, projectId: string, who: Who, button: "수락" | "거절") {
  await client.goto(`/me/projects/${projectId}`);
  const card = client.locator("li").filter({ hasText: ACC[who].name }).filter({ has: client.getByRole("button", { name: button }) });
  await card.getByRole("button", { name: button }).click();
}

async function openContract(page: Page, title: string) {
  await page.goto("/me/contracts");
  await page.getByRole("link").filter({ hasText: title }).click();
  await page.waitForURL(/\/contracts\//);
}

test.describe.serial("RFP 증거 화면 캡처", () => {
  let anon: Page, client: Page, free1: Page, free2: Page;
  let P1 = { id: "", title: "" }, P2 = { id: "", title: "" };

  test.beforeAll(async ({ browser }) => {
    anon = await ctxPage(browser);
    client = await ctxPage(browser);
    free1 = await ctxPage(browser);
    free2 = await ctxPage(browser);
    await login(client, ACC.client.email, ACC.client.password);
    await login(free1, ACC.free1.email, ACC.free1.password);
    await login(free2, ACC.free2.email, ACC.free2.password);
  });

  test("비로그인 홈, 로그인 화면, 로그인 뒤 머리글", async () => {
    await anon.goto("/");
    await shot(anon, "S01", [anon.getByRole("banner")]);
    await anon.goto("/login");
    await shot(anon, "S02", [anon.getByRole("button", { name: /Google/ })]);
    await client.goto("/");
    await shot(client, "S03", [client.getByRole("navigation", { name: "내 메뉴" })]);
  });

  test("새 의뢰인: 역할 선택, 등록 때 프로필 유도, 저장 뒤 등록 화면 복귀", async ({ browser }) => {
    const me = await ctxPage(browser);
    await me.goto("/signup");
    await me.getByLabel("이름").fill(NEWC.name);
    await me.getByLabel("이메일").fill(NEWC.email);
    await me.getByLabel("비밀번호 (8자 이상)").fill(NEWC.password);
    await me.getByRole("button").filter({ hasText: "가입" }).first().click();
    await expect(me.getByText("확인 메일을 보냈습니다.", { exact: false })).toBeVisible();
    // 메일 링크 누르기만 DB로 대신한다(실제 메일 링크는 2026-12-11 사람 시험에서 확인).
    sql(`update auth.users set email_confirmed_at = now() where email = '${NEWC.email}' and email_confirmed_at is null`);
    await me.goto("/login");
    await me.getByLabel("이메일").fill(NEWC.email);
    await me.getByLabel("비밀번호").fill(NEWC.password);
    await me.getByRole("button", { name: "로그인", exact: true }).click();
    await me.waitForURL(/\/onboarding\/role/);
    await shot(me, "S05", [me.getByRole("button", { name: /^의뢰인/ }), me.getByRole("button", { name: /^프리랜서/ })]);
    await me.getByRole("button", { name: /^의뢰인/ }).click();
    await me.waitForURL((u) => !u.pathname.startsWith("/onboarding"));
    await me.goto("/projects/new");
    await me.waitForURL(/\/me\/profile\?.*required=1/);
    await shot(me, "S06", [me.getByText("이 작업을 하려면 프로필의 필수 항목을 먼저 채워 주세요.", { exact: false })]);
    await me.locator('input[name="business_field"]').first().check();
    await me.getByRole("button", { name: /^저장/ }).click();
    await me.waitForURL(/\/projects\/new/);
    await shot(me, "S07", [me.getByLabel("제목 (필수)")]);
    await me.context().close();
  });

  test("프로필 화면: 의뢰인 공통과 의뢰인 항목, 프리랜서 기술 스택", async () => {
    await client.goto("/me/profile");
    await shot(client, "S08", [client.getByLabel("이름 (필수)")]);
    await client.getByLabel("회사명").scrollIntoViewIfNeeded();
    await shot(client, "S08b", [client.getByLabel("회사명")]);
    await free1.goto("/me/profile");
    await shot(free1, "S09", [free1.getByLabel("목록에 없는 기술 직접 입력")]);
  });

  test("지원자가 있는 프로젝트: 수정 잠금, 모집 중, 북마크, 추천", async () => {
    P1 = await createProject(client, "증거-수정잠금");
    await anon.goto(`/projects/${P1.id}`);
    await shot(anon, "S12", [anon.getByText("모집 중").first()]);
    await apply(free1, P1.id);
    await client.goto(`/projects/${P1.id}/edit`);
    await client.getByRole("button", { name: "다음" }).click();
    await client.getByRole("button", { name: "다음" }).click();
    await shot(client, "S10", [client.getByLabel("최소 예산 (만 원, 필수)"), client.getByLabel("모집 시작일 (필수)")]);
    await free1.goto(`/projects/${P1.id}`);
    await free1.getByRole("button", { name: "북마크", exact: true }).click();
    await expect(free1.getByRole("button", { name: "북마크 해제" })).toBeVisible();
    await shot(free1, "S22", [free1.getByRole("heading", { name: "비슷한 프로젝트" })]);
    await free1.goto("/me/bookmarks");
    await shot(free1, "S21", [free1.getByRole("link").filter({ hasText: P1.title })]);
  });

  test("모집 시작일 전 프로젝트: 모집 예정, 지원 불가", async () => {
    P2 = await createProject(client, "증거-모집예정", 2);
    await free1.goto(`/projects/${P2.id}`);
    await shot(free1, "S11", [free1.getByText(/부터 지원할 수 있습니다/)]);
  });

  test("직접 거절, 금액 거부, 수동 마감", async () => {
    const P3 = await createProject(client, "증거-금액거부");
    await apply(free1, P3.id);
    await apply(free2, P3.id);
    await decide(client, P3.id, "free2", "거절");
    await expect(client.getByText("지원을 거절했습니다.")).toBeVisible();
    await decide(client, P3.id, "free1", "수락");
    await client.getByRole("link", { name: "계약 진행하기" }).click();
    await client.waitForURL(/\/contracts\//);
    await client.getByLabel("합의 금액(만 원)").fill("150");
    await client.getByLabel("작업 기간(일)").fill("10");
    await client.getByRole("button", { name: "이 금액으로 제시" }).click();
    await expect(client.getByText("합의 금액을 제시했습니다.", { exact: false })).toBeVisible();
    await openContract(free1, P3.title);
    await free1.getByRole("button", { name: "거부" }).click();
    await expect(free1.getByText("금액을 거부했습니다.", { exact: false })).toBeVisible();
    await free1.goto("/me/applications");
    await shot(free1, "S14", [free1.locator("li").filter({ hasText: P3.title }).getByTestId("application-status")]);
    await anon.goto(`/projects/${P3.id}`);
    await shot(anon, "S15", [anon.getByText("모집 중").first()]);
    // 수동 마감: P1에 대기 중인 시험프리랜서1의 지원이 마감 알림을 받는다.
    await client.goto(`/me/projects/${P1.id}`);
    await client.getByRole("button", { name: "모집 마감" }).click();
    await expect(client.getByText("모집을 마감했습니다.", { exact: false })).toBeVisible();
  });

  test("계약 단계 화면, 공개 상태와 거래 상태, 서명 전 취소", async () => {
    const P4 = await createProject(client, "증거-계약단계");
    await apply(free1, P4.id);
    await decide(client, P4.id, "free1", "수락");
    await client.getByRole("link", { name: "계약 진행하기" }).click();
    await client.waitForURL(/\/contracts\//);
    await client.getByLabel("합의 금액(만 원)").fill("150");
    await client.getByLabel("작업 기간(일)").fill("10");
    await client.getByRole("button", { name: "이 금액으로 제시" }).click();
    await expect(client.getByText("합의 금액을 제시했습니다.", { exact: false })).toBeVisible();
    await openContract(free1, P4.title);
    await free1.getByRole("button", { name: "동의하고 계약서 만들기" }).click();
    await free1.getByRole("button", { name: "계약서에 서명" }).click();
    await expect(free1.getByRole("button", { name: "계약서에 서명" })).toHaveCount(0);
    await shot(free1, "S25", [free1.getByTestId("contract-status")]);
    await openContract(client, P4.title);
    await shot(client, "S13", [client.getByRole("button", { name: "계약 취소" })]);
    await anon.goto(`/projects/${P4.id}`);
    await shot(anon, "S16a", [anon.getByText("모집 마감").first()]);
    await client.goto("/me/projects");
    await shot(client, "S16b", [client.locator("li").filter({ hasText: P4.title })]);
    await openContract(client, P4.title);
    await client.getByRole("button", { name: "계약 취소" }).click();
    await expect(client.getByText("계약을 취소했습니다.", { exact: false })).toBeVisible();
    await shot(client, "S13b", [client.getByTestId("contract-status")]);
  });

  test("알림 목록, 머리글 숫자, 좁은 화면 메뉴 숫자, 모두 읽음", async ({ browser }) => {
    await free1.goto("/notifications");
    await shot(free1, "S17", [free1.getByRole("main").locator("li").first()]);
    await free2.goto("/notifications");
    await shot(free2, "S17b", [free2.getByRole("main").locator("li").first()]);
    await client.goto("/");
    await shot(client, "S18", [client.getByRole("link", { name: /알림, 읽지 않음/ })]);
    const narrow = await ctxPage(browser, 390, 844);
    // 좁은 화면은 머리글 메뉴가 접혀 있어 "내 메뉴" 대신 "메뉴" 요약 단추가 보인다.
    await narrow.goto("/login");
    await narrow.getByLabel("이메일").fill(ACC.client.email);
    await narrow.getByLabel("비밀번호").fill(ACC.client.password);
    await narrow.getByRole("button", { name: "로그인", exact: true }).click();
    const menu = narrow.locator("summary").filter({ hasText: "메뉴" });
    await expect(menu).toBeVisible();
    await narrow.goto("/");
    await shot(narrow, "S19", [menu]);
    await narrow.context().close();
    await client.goto("/notifications");
    await client.getByRole("button", { name: "모두 읽음" }).click();
    await expect(client.getByText("알림을 모두 읽음으로 바꿨습니다.")).toBeVisible();
    await shot(client, "S20", [client.getByText("알림을 모두 읽음으로 바꿨습니다."), client.getByRole("link", { name: "알림", exact: true })]);
  });

  test("AI 단가 분석 리포트와 예산 반영", async () => {
    test.setTimeout(600_000);
    await client.goto(`/projects/${P2.id}/estimate`);
    await client.getByRole("button", { name: "AI로 단가 분석하기" }).click();
    await expect(client.getByRole("button", { name: "이 범위로 예산 반영" })).toBeVisible({ timeout: 300_000 });
    await shot(client, "S23", [client.getByRole("main").locator("table, ol, ul").first()]);
    await client.getByRole("button", { name: "이 범위로 예산 반영" }).scrollIntoViewIfNeeded();
    await shot(client, "S23b", [client.getByRole("button", { name: "이 범위로 예산 반영" })]);
    await client.getByRole("button", { name: "이 범위로 예산 반영" }).click();
    await page_wait(client);
    await shot(client, "S23c", [client.getByRole("status").first()]);
  });

  test("결제 내역 화면", async () => {
    await client.goto("/me/payments");
    await shot(client, "S24", [client.getByRole("heading").first()]);
  });

  test("공개 프로필: 평균 별점과 리뷰 목록", async () => {
    const rows = sqlJson(`select reviewee_id::text as id from public.reviews group by reviewee_id order by count(*) desc limit 1`);
    const id = String(rows[0]?.id ?? "");
    expect(id).not.toBe("");
    await anon.goto(`/users/${id}`);
    // 실제 사용자 계정이라 이름과 사진을 가린다.
    await anon.evaluate(() => {
      document.querySelectorAll("h1, main img").forEach((el) => el.setAttribute("data-demo-mask", ""));
      // 사진이 없으면 이름 첫 글자 원형이 보인다. 제목 묶음 바로 앞 요소(원형)도 가린다.
      const h = document.querySelector("main h1");
      h?.parentElement?.previousElementSibling?.setAttribute("data-demo-mask", "");
      // 소개 글과 포트폴리오 링크도 가리고, 가림 강도를 높인다(로키 검수 2026-12-17).
      document.querySelectorAll("main p.leading-relaxed, main dd a[target=_blank]").forEach((el) => el.setAttribute("data-demo-mask", ""));
      const st = document.createElement("style");
      st.textContent = "[data-demo-mask]{filter:blur(14px) !important}";
      document.head.appendChild(st);
    });
    await shot(anon, "S26", [anon.getByText(/평균|별점/).first()]);
  });

  test("로그아웃 뒤 보호 화면은 로그인으로", async ({ browser }) => {
    // 시험 프리랜서2 세션으로 한다. 다른 시험 계정의 세션에 영향을 주지 않으려고 마지막에 둔다.
    await free2.getByRole("button", { name: "로그아웃" }).click().catch(async () => {
      await free2.goto("/");
      await free2.getByRole("button", { name: "로그아웃" }).click();
    });
    await free2.waitForURL((u) => u.pathname === "/");
    await free2.goto("/me/profile");
    await free2.waitForURL(/\/login/);
    await shot(free2, "S04", [free2.getByRole("button", { name: "로그인", exact: true })]);
    void browser;
  });
});

async function page_wait(p: Page) {
  await p.waitForLoadState("networkidle").catch(() => {});
  await p.waitForTimeout(1500);
}

// 앞 회차가 만든 북마크와 알림을 쓴다. 단독 실행: -g "누른 뒤"
test("누른 뒤 이동: 알림에서 관련 화면, 북마크에서 상세", async ({ browser }) => {
  test.setTimeout(120_000);
  const free1 = await ctxPage(browser);
  await login(free1, ACC.free1.email, ACC.free1.password);
  await free1.goto("/notifications");
  // 알림 항목은 읽음 처리 뒤 관련 화면으로 보내는 폼 버튼이다.
  const first = free1.getByRole("main").locator("li button").first();
  const before = free1.url();
  await first.click();
  await free1.waitForURL((u) => u.toString() !== before);
  await shot(free1, "S17c", [free1.getByRole("main").locator("h1").first()]);
  await free1.goto("/me/bookmarks");
  await free1.getByRole("main").locator("li a").first().click();
  await free1.waitForURL(/\/projects\/[0-9a-f-]+$/);
  await shot(free1, "S21b", [free1.getByRole("link", { name: "지원하기" }).or(free1.getByText(/지원할 수 없|마감/).first())]);
  await free1.context().close();
});
