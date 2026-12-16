// RFP 기준별 답변 페이지(public/rfp)에 붙일 블랙박스 시연 영상 녹화(2026-12-17).
// 시험 흐름은 e2e/acceptance-gaps.spec.ts(G1, G3)와 feedback.spec.ts(AI 예산 추정)를 그대로 따른다.
// 영상 하나에 한 사람의 화면만 담는다. 다른 사람의 행동은 녹화하지 않는 창에서 한다.
// 화면 아래 자막 한 줄로 지금 하는 일을 보인다. 이메일 입력 칸은 흐리게 가린다.
// 결과: public/rfp/media/V1.webm ~ V9.webm. 정리: supabase/tests/e2e_acceptance_cleanup.sql
// 녹화 webm에는 길이와 탐색 색인이 없다. finish()가 Playwright 내장 ffmpeg로 다시 감싸(-c copy) 붙인다.
// V2는 AI 응답 대기(약 2분)가 길어 녹화 뒤 손으로 두 토막으로 자른다(2026-12-17 기준 0~13초, 136초~끝):
//   ffmpeg -i V2.webm -t 13 -c copy V2a.webm ; ffmpeg -ss 136 -i V2.webm -c copy V2b.webm
//   자를 시각은 녹화마다 다르다. 장면을 뽑아 "분석 중" 화면의 시작과 끝을 보고 정한다.
import { test, expect, type Browser, type Page, type BrowserContext } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, statSync } from "node:fs";
import { homedir } from "node:os";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};
const CLIENT = { email: env("E2E_CLIENT_EMAIL"), password: env("E2E_CLIENT_PASSWORD"), name: "시험의뢰인" };
const FREE1 = { email: env("E2E_FREE1_EMAIL"), password: env("E2E_FREE1_PASSWORD"), name: "시험프리랜서1" };
// 정리 SQL이 찾는 형식: 제목 E2E-월일시분초-, 새 계정 wb-e2e-new-*@example.com
const STAMP = new Date().toISOString().slice(5, 19).replace(/[-:T]/g, "");
const RUN = `E2E-${STAMP}`;
const NEW = {
  email: `wb-e2e-new-${STAMP}-demo@example.com`,
  password: `Wb!${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 6)}`,
  name: `새프리랜서${STAMP.slice(-4)}`,
};
const OUT = "public/rfp/media";

function sql(query: string) {
  execFileSync("npx", ["supabase", "db", "query", "--remote", "--yes", query], { stdio: "pipe" });
}

function kstDate(daysAhead: number): string {
  return new Date(Date.now() + 9 * 3600_000 + daysAhead * 86400_000).toISOString().slice(0, 10);
}

// 녹화 창마다 넣는 자막 막대, 누른 자리 표시, 이메일 칸 가림.
const OVERLAY = () => {
  const draw = () => {
    if (!document.body || document.getElementById("demo-cap")) return;
    const st = document.createElement("style");
    st.textContent = `#demo-cap{position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:rgba(17,24,39,.88);color:#fff;
      font:600 20px/1.4 "Apple SD Gothic Neo","Noto Sans KR",sans-serif;padding:10px 18px;text-align:center;pointer-events:none}
      #demo-cap:empty{display:none}
      .demo-dot{position:fixed;z-index:2147483646;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;
      border:3px solid #2563eb;background:rgba(37,99,235,.18);pointer-events:none;animation:demo-dot .7s ease-out forwards}
      @keyframes demo-dot{to{transform:scale(1.8);opacity:0}}
      input[type=email],input[name=email],[data-demo-mask]{filter:blur(6px)}`;
    document.head.appendChild(st);
    const cap = document.createElement("div");
    cap.id = "demo-cap";
    cap.textContent = sessionStorage.getItem("demo-cap") ?? "";
    document.body.appendChild(cap);
  };
  document.addEventListener("DOMContentLoaded", draw);
  new MutationObserver(draw).observe(document, { childList: true, subtree: true });
  document.addEventListener("mousedown", (e) => {
    const d = document.createElement("div");
    d.className = "demo-dot";
    d.style.left = `${e.clientX}px`;
    d.style.top = `${e.clientY}px`;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 800);
  }, true);
};

async function say(page: Page, text: string, hold = 1200) {
  await page.evaluate((t) => {
    sessionStorage.setItem("demo-cap", t);
    const c = document.getElementById("demo-cap");
    if (c) c.textContent = t;
  }, text);
  await page.waitForTimeout(hold);
}

type Rec = { ctx: BrowserContext; page: Page; name: string };

async function record(browser: Browser, name: string): Promise<Rec> {
  const ctx = await browser.newContext({ recordVideo: { dir: `test-results-demo/raw-${name}`, size: { width: 1280, height: 720 } } });
  await ctx.addInitScript(OVERLAY);
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  return { ctx, page, name };
}

async function plain(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  return page;
}

async function finish(r: Rec) {
  await r.page.waitForTimeout(1500);
  const video = r.page.video();
  await r.ctx.close();
  mkdirSync(OUT, { recursive: true });
  const src = await video!.path();
  renameSync(src, `${OUT}/${r.name}.webm`);
  // 길이와 탐색 색인 붙이기(Playwright 내장 ffmpeg, 다시 인코딩하지 않음)
  const cache = `${homedir()}/Library/Caches/ms-playwright`;
  const dir = existsSync(cache) ? readdirSync(cache).find((d) => d.startsWith("ffmpeg-")) : undefined;
  if (dir) {
    const bin = readdirSync(`${cache}/${dir}`).find((f) => f.startsWith("ffmpeg"))!;
    const tmp = `test-results-demo/${r.name}-fixed.webm`;
    execFileSync(`${cache}/${dir}/${bin}`, ["-hide_banner", "-loglevel", "error", "-y", "-i", `${OUT}/${r.name}.webm`, "-c", "copy", tmp]);
    renameSync(tmp, `${OUT}/${r.name}.webm`);
  } else console.log("[주의] Playwright 내장 ffmpeg 없음: 영상에 탐색 색인이 없습니다");
  console.log(`[영상] ${r.name}.webm ${(statSync(`${OUT}/${r.name}.webm`).size / 1048576).toFixed(2)} MiB`);
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "내 메뉴" })).toBeVisible();
}

async function openContract(page: Page, title: string) {
  await page.goto("/me/contracts");
  await page.getByRole("link").filter({ hasText: title }).click();
  await page.waitForURL(/\/contracts\//);
}

test.describe.serial("RFP 시연 영상", () => {
  const project = { id: "", title: "" };

  test("V1 이메일 가입, 역할 선택, 프리랜서 프로필", async ({ browser }) => {
    const r = await record(browser, "V1");
    const me = r.page;
    await me.goto("/signup");
    await say(me, "이메일로 가입합니다");
    await me.getByLabel("이름").fill(NEW.name);
    await me.getByLabel("이메일").fill(NEW.email);
    await me.getByLabel("비밀번호 (8자 이상)").fill(NEW.password);
    await me.getByRole("button").filter({ hasText: "가입" }).first().click();
    await expect(me.getByText("확인 메일을 보냈습니다.", { exact: false })).toBeVisible();
    await say(me, "확인 메일을 보냈습니다. 메일 링크를 눌러야 로그인됩니다", 2000);
    // 메일 링크 누르기만 DB로 대신한다(실제 메일 링크는 사람 시험 H05에서 확인).
    sql(`update auth.users set email_confirmed_at = now() where email = '${NEW.email}' and email_confirmed_at is null`);
    await say(me, "메일 확인 뒤 로그인합니다");
    await me.goto("/login");
    await me.getByLabel("이메일").fill(NEW.email);
    await me.getByLabel("비밀번호").fill(NEW.password);
    await me.getByRole("button", { name: "로그인", exact: true }).click();
    await me.waitForURL(/\/onboarding\/role/);
    await say(me, "첫 로그인: 역할을 하나 고릅니다", 1800);
    await me.getByRole("button", { name: /^프리랜서/ }).click();
    await me.waitForURL(/\/me\/profile/);
    await say(me, "프리랜서 프로필: 활동 분야, 기술 스택, 경력, 단가");
    await me.getByRole("checkbox", { name: "웹 개발", exact: true }).check();
    await me.getByRole("checkbox", { name: "React", exact: true }).check();
    await me.getByLabel("경력 연수 (필수)").fill("3");
    await me.getByLabel("시간당 단가, 원 (필수)").fill("30000");
    await me.getByRole("button", { name: /^저장/ }).click();
    await expect(me.getByRole("navigation", { name: "내 메뉴" })).toBeVisible();
    await say(me, "프로필을 저장했습니다", 1800);
    await finish(r);
  });

  test("V2 프로젝트 등록 3단계와 AI 예산 추정", async ({ browser }) => {
    const r = await record(browser, "V2");
    const c = r.page;
    await login(c, CLIENT.email, CLIENT.password);
    project.title = `${RUN}-홈페이지 리뉴얼`;
    await c.goto("/projects/new");
    await say(c, "의뢰인이 프로젝트를 등록합니다. 1단계: 기본 정보");
    await c.getByLabel("제목 (필수)").fill(project.title);
    await c.getByRole("radio", { name: "웹 개발" }).check();
    await c.getByLabel("설명 (필수)").fill("회원가입과 로그인, 게시글 목록과 작성 화면이 있는 커뮤니티 웹사이트를 만듭니다.");
    await c.getByRole("button", { name: "다음" }).click();
    await say(c, "2단계: 필요한 기술");
    await c.getByRole("checkbox", { name: "React", exact: true }).check();
    await c.getByRole("button", { name: "다음" }).click();
    await say(c, "3단계: 일정과 예산. AI가 설명과 기술을 보고 예산을 추정합니다");
    await c.getByLabel("예상 기간 (일, 필수)").fill("30");
    await c.getByRole("button", { name: "AI로 예산 추정" }).click();
    await expect(c.getByText(/예산 칸에 \d+만 원 ~ \d+만 원을 넣었습니다/)).toBeVisible({ timeout: 200_000 });
    await say(c, "AI 추정 결과가 예산 칸에 들어갔습니다", 2500);
    await c.getByLabel("모집 마감일 (필수)").fill(kstDate(5));
    await c.getByRole("button", { name: "등록하기" }).click();
    await expect(c.getByText("프로젝트를 등록했습니다.")).toBeVisible();
    project.id = new URL(c.url()).pathname.split("/")[2];
    await say(c, "등록을 마쳤습니다", 2000);
    await finish(r);
  });

  test("V3 비로그인 검색, 필터, 정렬, 쪽 이동", async ({ browser }) => {
    const r = await record(browser, "V3");
    const a = r.page;
    await a.goto("/projects");
    await say(a, "로그인하지 않고 프로젝트 목록을 봅니다. 한 쪽에 10개");
    await a.getByRole("navigation", { name: "페이지" }).getByRole("link", { name: "2", exact: true }).click();
    await a.waitForURL(/page=2/);
    await say(a, "2쪽으로 이동했습니다. 조건은 주소에 남습니다");
    await a.getByRole("navigation", { name: "정렬" }).getByRole("link", { name: "마감임박순" }).click();
    await a.waitForURL(/sort=deadline/);
    await say(a, "마감임박순으로 정렬합니다");
    await a.getByRole("navigation", { name: "정렬" }).getByRole("link", { name: "예산 높은순" }).click();
    await a.waitForURL(/sort=budget/);
    await say(a, "예산 높은순으로 정렬합니다");
    await a.getByPlaceholder("제목이나 설명으로 찾기").first().fill("홈페이지");
    await say(a, "키워드와 필터 5종: 카테고리, 예산, 기술 스택, 마감일, 모집 상태");
    await a.getByText("필터", { exact: true }).click();
    await a.getByLabel("카테고리").selectOption("웹 개발");
    await a.getByRole("checkbox", { name: "React", exact: true }).check();
    await a.getByLabel("모집 상태").selectOption({ label: "모집 중" });
    await a.getByRole("button", { name: "필터 적용" }).click();
    await a.waitForURL(/\/projects\?/);
    await expect(a.getByRole("link").filter({ hasText: project.title }).first()).toBeVisible();
    await say(a, "조건에 맞는 프로젝트만 남았습니다", 2500);
    await finish(r);
  });

  test("V4 프리랜서 북마크와 지원, 내 지원 현황", async ({ browser }) => {
    const r = await record(browser, "V4");
    const me = r.page;
    await login(me, NEW.email, NEW.password);
    await me.goto(`/projects/${project.id}`);
    await say(me, "프로젝트 상세: 정보, 지원자 수, 상태, 아래에 추천 프로젝트");
    await me.mouse.wheel(0, 700);
    await me.waitForTimeout(1200);
    await me.mouse.wheel(0, -700);
    await say(me, "북마크를 켭니다");
    await me.getByRole("button", { name: "북마크", exact: true }).click();
    await expect(me.getByRole("button", { name: "북마크 해제" })).toBeVisible();
    await say(me, "지원서를 씁니다");
    await me.getByRole("link", { name: "지원하기" }).click();
    await me.getByLabel("자기소개").fill("React로 커뮤니티 사이트를 세 번 만들었습니다.");
    await me.getByLabel("예상 단가(만 원)").fill("5");
    await me.getByLabel("예상 기간(일)").fill("10");
    await me.getByRole("button", { name: "지원서 제출" }).click();
    await me.waitForURL(/\/me\/applications/);
    await say(me, "제출하면 내 지원 현황으로 바로 이동합니다. 상태: 검토 대기", 2500);
    await finish(r);
  });

  test("V5 지원자 수락과 다른 지원자 자동 마감", async ({ browser }) => {
    // 녹화하지 않는 창: 두 번째 지원자
    const f1 = await plain(browser);
    await login(f1, FREE1.email, FREE1.password);
    await f1.goto(`/projects/${project.id}`);
    await f1.getByRole("link", { name: "지원하기" }).click();
    await f1.getByLabel("자기소개").fill("두 번째 지원자입니다.");
    await f1.getByLabel("예상 단가(만 원)").fill("6");
    await f1.getByLabel("예상 기간(일)").fill("12");
    await f1.getByRole("button", { name: "지원서 제출" }).click();
    await f1.waitForURL(/\/me\/applications/);
    await f1.context().close();

    const r = await record(browser, "V5");
    const c = r.page;
    await login(c, CLIENT.email, CLIENT.password);
    await c.goto("/notifications");
    await say(c, "의뢰인 알림: 새 지원자가 있습니다", 1800);
    await c.goto(`/me/projects/${project.id}`);
    await say(c, "지원자 관리: 지원자 두 명", 1800);
    await c.locator("li").filter({ hasText: NEW.name }).getByRole("button", { name: "수락" }).click();
    await expect(c.getByText("거래 단계: 계약 대기")).toBeVisible();
    await say(c, "한 명을 수락하면 계약 대기가 되고, 다른 지원은 자동으로 마감됩니다", 3000);
    await finish(r);
  });

  test("V6 다른 지원자의 자동 마감 알림과 상태", async ({ browser }) => {
    const r = await record(browser, "V6");
    const f = r.page;
    await login(f, FREE1.email, FREE1.password);
    await f.goto("/notifications");
    await say(f, "수락되지 않은 지원자에게도 알림이 갑니다", 2000);
    await f.goto("/me/applications");
    await expect(f.locator("li").filter({ hasText: project.title }).getByTestId("application-status")).toHaveText("다른 지원자 수락으로 마감");
    await say(f, "내 지원 현황: 다른 지원자 수락으로 마감", 2500);
    await finish(r);
  });

  test("V7 수락 알림, 금액 동의, 계약서 서명", async ({ browser }) => {
    // 녹화하지 않는 창: 의뢰인이 합의 금액을 제시한다
    const c = await plain(browser);
    await login(c, CLIENT.email, CLIENT.password);
    await openContract(c, project.title);
    await c.getByLabel("합의 금액(만 원)").fill("5");
    await c.getByLabel("작업 기간(일)").fill("10");
    await c.getByRole("button", { name: "이 금액으로 제시" }).click();
    await expect(c.getByText("합의 금액을 제시했습니다.")).toBeVisible();
    await c.context().close();

    const r = await record(browser, "V7");
    const me = r.page;
    await login(me, NEW.email, NEW.password);
    await me.goto("/notifications");
    await say(me, "프리랜서 알림: 지원이 수락되었습니다", 1800);
    await me.goto("/me/applications");
    await expect(me.locator("li").filter({ hasText: project.title }).getByTestId("application-status")).toHaveText("수락됨");
    await say(me, "내 지원 현황: 수락됨");
    await openContract(me, project.title);
    await say(me, "계약서: 의뢰인이 제시한 합의 금액을 봅니다", 1800);
    await me.getByRole("button", { name: "동의하고 계약서 만들기" }).click();
    await say(me, "동의하면 계약서가 만들어집니다");
    await me.getByRole("button", { name: "계약서에 서명" }).click();
    await expect(me.getByRole("button", { name: "계약서에 서명" })).toHaveCount(0);
    await say(me, "프리랜서가 서명했습니다. 의뢰인 서명을 기다립니다", 2500);
    await finish(r);
  });

  test("V8 의뢰인 서명과 토스 테스트 결제창", async ({ browser }) => {
    const r = await record(browser, "V8");
    const c = r.page;
    await login(c, CLIENT.email, CLIENT.password);
    await openContract(c, project.title);
    await say(c, "의뢰인도 계약서에 서명합니다");
    await c.getByRole("button", { name: "계약서에 서명" }).click();
    await expect(c.getByRole("button", { name: /결제하기$/ })).toBeVisible();
    await say(c, "양측 서명 뒤 결제 대기: 전체 금액을 플랫폼에 예치합니다", 2000);
    await c.getByRole("button", { name: /결제하기$/ }).click();
    const toss = c.frameLocator('iframe[src*="payment-gateway-sandbox.tosspayments.com"]').first();
    await expect(toss.getByText("결제 방법을 선택해주세요")).toBeVisible({ timeout: 60_000 });
    await expect(toss.getByText("50,000원").first()).toBeVisible();
    await say(c, "토스 테스트 결제창이 계약 금액 50,000원으로 열립니다. 카드 인증부터는 사람이 진행합니다", 3500);
    await finish(r);
  });

  test("V9 프로젝트 소프트 삭제", async ({ browser }) => {
    // 녹화하지 않는 창: 지울 프로젝트를 하나 만든다
    const c0 = await plain(browser);
    await login(c0, CLIENT.email, CLIENT.password);
    const title = `${RUN}-삭제 시연`;
    await c0.goto("/projects/new");
    await c0.getByLabel("제목 (필수)").fill(title);
    await c0.getByRole("radio", { name: "웹 개발" }).check();
    await c0.getByLabel("설명 (필수)").fill("삭제 시연용 프로젝트입니다.");
    await c0.getByRole("button", { name: "다음" }).click();
    await c0.getByRole("checkbox", { name: "React", exact: true }).check();
    await c0.getByRole("button", { name: "다음" }).click();
    await c0.getByLabel("예상 기간 (일, 필수)").fill("10");
    await c0.getByLabel("최소 예산 (만 원, 필수)").fill("100");
    await c0.getByLabel("최대 예산 (만 원, 필수)").fill("200");
    await c0.getByLabel("모집 마감일 (필수)").fill(kstDate(5));
    await c0.getByRole("button", { name: "등록하기" }).click();
    await expect(c0.getByText("프로젝트를 등록했습니다.")).toBeVisible();
    const id = new URL(c0.url()).pathname.split("/")[2];
    await c0.context().close();

    const r = await record(browser, "V9");
    const c = r.page;
    await login(c, CLIENT.email, CLIENT.password);
    await c.goto(`/projects/${id}`);
    await say(c, "의뢰인이 자기 프로젝트를 삭제합니다");
    await c.getByRole("button", { name: "삭제", exact: true }).click();
    await c.waitForURL(/\/projects\?.*deleted/);
    await say(c, "삭제는 기록만 남기는 소프트 삭제입니다", 1500);
    await c.goto(`/projects?q=${encodeURIComponent(title)}`);
    await expect(c.getByText("조건에 맞는 프로젝트가 없습니다.")).toBeVisible();
    await say(c, "목록과 검색에서 사라졌습니다", 2500);
    await finish(r);
  });
});
