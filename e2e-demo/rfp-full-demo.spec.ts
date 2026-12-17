// 제출용 시연 영상: 가입부터 리뷰까지 한 편(2026-12-17).
// 배포 주소에서 한 창으로 녹화하고, 사람 역할은 로그아웃과 로그인으로 바꾼다(의뢰인 1, 새 프리랜서 1).
// 요구(인계 2026-12-16 (3)): 금액 제시 화면에서 1만 원, 결제창에서 일반 카드, 완료 승인과 양쪽 리뷰까지 화면으로.
// 결제창의 카드 결제는 사람이 한다(토스 테스트, 실제 돈 안 나감). 그래서 --headed로만 실행한다.
// 실행: npx playwright test -c playwright.demo.config.ts rfp-full-demo --headed
// 후처리: node e2e-demo/rfp-full-demo-cut.mjs  (AI 대기와 사람 결제 대기를 잘라 mp4로 만든다)
// 정리: npx supabase db query --remote --yes -f supabase/tests/e2e_acceptance_cleanup.sql
import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};
const CLIENT = { email: env("E2E_CLIENT_EMAIL"), password: env("E2E_CLIENT_PASSWORD") };
const STAMP = new Date().toISOString().slice(5, 19).replace(/[-:T]/g, "");
const NEW = {
  email: `wb-e2e-new-${STAMP}-full@example.com`,
  password: `Wb!${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 6)}`,
  name: `새프리랜서${STAMP.slice(-4)}`,
};
const TITLE = `E2E-${STAMP}-커뮤니티 웹사이트 제작`;
const OUT = "test-results-demo/full";
const sql = (q: string) => execFileSync("npx", ["supabase", "db", "query", "--remote", "--yes", q], { stdio: "pipe" });
const kstDate = (d: number) => new Date(Date.now() + 9 * 3600_000 + d * 86400_000).toISOString().slice(0, 10);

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

test.use({ viewport: null, launchOptions: { slowMo: 300, args: ["--window-size=1280,900"] } });

test("제출용 시연 영상: 가입부터 리뷰까지", async ({ browser }) => {
  test.setTimeout(40 * 60_000);
  mkdirSync(OUT, { recursive: true });
  // 높이 720에서는 토스 결제창이 오른쪽 아래로 밀려 잘린다(2026-12-17 16:22 관찰). 191 시험에서 정상이던 1280x800을 쓴다.
  // 크기 흉내(viewport)를 쓰면 토스 결제창 안쪽이 창 바깥 크기 기준으로 밀린다. 흉내를 끄고 실제 창 크기(--window-size)를 쓴다.
  const ctx = await browser.newContext({ viewport: null, recordVideo: { dir: `${OUT}/raw`, size: { width: 1280, height: 800 } } });
  const t0 = Date.now();
  await ctx.addInitScript(OVERLAY);
  const p = await ctx.newPage();
  p.on("dialog", (d) => d.accept());
  // 잘라 낼 구간: [시작 초, 끝 초]
  const cuts: [number, number][] = [];
  const now = () => (Date.now() - t0) / 1000;

  const say = async (text: string, hold = 1500) => {
    await p.evaluate((t) => {
      sessionStorage.setItem("demo-cap", t);
      const c = document.getElementById("demo-cap");
      if (c) c.textContent = t;
    }, text);
    await p.waitForTimeout(hold);
  };
  const login = async (who: string, email: string, password: string) => {
    await p.goto("/login");
    await say(`${who}으로 로그인합니다`, 1000);
    await p.getByLabel("이메일").fill(email);
    await p.getByLabel("비밀번호").fill(password);
    await p.getByRole("button", { name: "로그인", exact: true }).click();
    await expect(p.getByRole("navigation", { name: "내 메뉴" })).toBeVisible();
  };
  const logout = async () => {
    await p.getByRole("navigation", { name: "내 메뉴" }).getByRole("button", { name: "로그아웃" }).click();
    await expect(p.getByRole("navigation", { name: "내 메뉴" })).toHaveCount(0);
  };
  const openContract = async () => {
    await p.goto("/me/contracts");
    await p.getByRole("link").filter({ hasText: TITLE }).click();
    await p.waitForURL(/\/contracts\//);
  };

  // 1 프리랜서 가입
  await p.goto("/");
  await say("워크브릿지: 의뢰인과 프리랜서를 잇는 외주 플랫폼입니다", 2500);
  await p.goto("/signup");
  await say("프리랜서가 이메일로 가입합니다");
  await p.getByLabel("이름").fill(NEW.name);
  await p.getByLabel("이메일").fill(NEW.email);
  await p.getByLabel("비밀번호 (8자 이상)").fill(NEW.password);
  await p.getByRole("button").filter({ hasText: "가입" }).first().click();
  await expect(p.getByText("확인 메일을 보냈습니다.", { exact: false })).toBeVisible();
  await say("확인 메일을 보냈습니다. 메일 링크를 누르면 로그인할 수 있습니다", 2000);
  // 시험 주소(example.com)는 메일을 받을 수 없어 메일 링크 누르기만 DB로 대신한다.
  sql(`update auth.users set email_confirmed_at = now() where email = '${NEW.email}' and email_confirmed_at is null`);
  await login("새 프리랜서", NEW.email, NEW.password);
  await p.waitForURL(/\/onboarding\/role/);
  await say("첫 로그인: 역할을 고릅니다", 1500);
  await p.getByRole("button", { name: /^프리랜서/ }).click();
  await p.waitForURL(/\/me\/profile/);
  await say("프로필: 활동 분야, 기술 스택, 경력, 단가");
  await p.getByRole("checkbox", { name: "웹 개발", exact: true }).check();
  await p.getByRole("checkbox", { name: "React", exact: true }).check();
  await p.getByLabel("경력 연수 (필수)").fill("3");
  await p.getByLabel("시간당 단가, 원 (필수)").fill("30000");
  await p.getByRole("button", { name: /^저장/ }).click();
  await say("프로필을 저장했습니다", 1500);
  await logout();

  // 2 의뢰인 프로젝트 등록과 AI 예산 추정
  await login("의뢰인", CLIENT.email, CLIENT.password);
  await p.goto("/projects/new");
  await say("의뢰인이 프로젝트를 등록합니다. 1단계: 기본 정보");
  await p.getByLabel("제목 (필수)").fill(TITLE);
  await p.getByRole("radio", { name: "웹 개발" }).check();
  await p.getByLabel("설명 (필수)").fill("회원가입과 로그인, 게시글 목록과 작성 화면이 있는 커뮤니티 웹사이트를 만듭니다.");
  await p.getByRole("button", { name: "다음" }).click();
  await say("2단계: 필요한 기술");
  await p.getByRole("checkbox", { name: "React", exact: true }).check();
  await p.getByRole("button", { name: "다음" }).click();
  await say("3단계: 일정, 예산, 모집 마감일");
  await p.getByLabel("예상 기간 (일, 필수)").fill("30");
  await p.getByLabel("최소 예산 (만 원, 필수)").fill("100");
  await p.getByLabel("최대 예산 (만 원, 필수)").fill("200");
  await p.getByLabel("모집 마감일 (필수)").fill(kstDate(5));
  await p.getByRole("button", { name: "등록하기" }).click();
  await expect(p.getByText("프로젝트를 등록했습니다.")).toBeVisible();
  const pid = new URL(p.url()).pathname.split("/")[2];
  // 등록 전 AI 추정은 의뢰인마다 하루 5회라, 등록 뒤 상세의 AI 단가 분석(프로젝트마다 하루 5회)을 보인다. 같은 분석 함수다.
  await p.goto(`/projects/${pid}/estimate`);
  await say("AI 단가 분석: 설명을 기능 단위로 나누고 기능별 단가와 근거를 붙입니다");
  if (process.env.DEMO_SKIP_AI) { console.log("[리허설] AI 단계 건너뜀"); } else {
  await p.getByRole("button", { name: "AI로 단가 분석하기" }).click();
  await say("AI가 분석하고 있습니다(1~2분, 영상에서는 기다리는 시간을 줄였습니다)", 4000);
  const aiFrom = now();
  await expect(p.getByRole("heading", { name: "분석 리포트" })).toBeVisible({ timeout: 200_000 });
  cuts.push([aiFrom, now() - 1]);
  await say("분석 리포트: 기능별 단가, 근거, 총액", 2500);
  await p.mouse.wheel(0, 500);
  await p.waitForTimeout(1500);
  await say("총액의 90~110% 범위로 프로젝트 예산을 바꿀 수 있습니다");
  await p.getByRole("button", { name: "이 범위로 예산 반영" }).click();
  await p.waitForURL(/updated=1/);
  }
  await say("등록을 마쳤습니다", 1500);
  await logout();

  // 3 프리랜서 검색과 지원
  await login("새 프리랜서", NEW.email, NEW.password);
  await p.goto("/projects");
  await say("프리랜서가 프로젝트를 찾습니다");
  await p.getByPlaceholder("제목이나 설명으로 찾기").first().fill(TITLE);
  await p.getByPlaceholder("제목이나 설명으로 찾기").first().press("Enter");
  await p.getByRole("link").filter({ hasText: TITLE }).first().click();
  await p.waitForURL(new RegExp(`/projects/${pid}`));
  await say("상세 화면: 예산, 기간, 기술, 지원자 수");
  await p.getByRole("link", { name: "지원하기" }).click();
  await p.getByLabel("자기소개").fill("React로 커뮤니티 사이트를 세 번 만들었습니다.");
  await p.getByLabel("예상 단가(만 원)").fill("1");
  await p.getByLabel("예상 기간(일)").fill("10");
  await say("지원서: 자기소개, 예상 단가 1만 원, 기간 10일");
  await p.getByRole("button", { name: "지원서 제출" }).click();
  await p.waitForURL(/\/me\/applications/);
  await say("내 지원 현황: 검토 대기", 2000);
  await logout();

  // 4 의뢰인 수락과 금액 제시
  await login("의뢰인", CLIENT.email, CLIENT.password);
  await p.goto("/notifications");
  await say("의뢰인 알림: 새 지원자가 있습니다", 2000);
  await p.goto(`/me/projects/${pid}`);
  await say("지원자 관리에서 지원자를 수락합니다");
  await p.locator("li").filter({ hasText: NEW.name }).getByRole("button", { name: "수락" }).click();
  await expect(p.getByText("거래 단계: 계약 대기")).toBeVisible();
  await say("계약 대기로 바뀌었습니다", 1500);
  await openContract();
  await say("계약서: 합의 금액 1만 원, 작업 기간 10일을 제시합니다");
  await p.getByLabel("합의 금액(만 원)").fill("1");
  await p.getByLabel("작업 기간(일)").fill("10");
  await p.getByRole("button", { name: "이 금액으로 제시" }).click();
  await expect(p.getByText("합의 금액을 제시했습니다.")).toBeVisible();
  await say("금액을 제시했습니다", 1500);
  await logout();

  // 5 프리랜서 동의와 서명
  await login("새 프리랜서", NEW.email, NEW.password);
  await openContract();
  await say("프리랜서가 제시 금액을 보고 동의합니다");
  await p.getByRole("button", { name: "동의하고 계약서 만들기" }).click();
  await say("계약서가 만들어졌습니다. 서명합니다");
  await p.getByRole("button", { name: "계약서에 서명" }).click();
  await expect(p.getByRole("button", { name: "계약서에 서명" })).toHaveCount(0);
  await say("프리랜서 서명 완료. 의뢰인 서명을 기다립니다", 2000);
  await logout();

  // 6 의뢰인 서명과 토스 테스트 결제(사람)
  await login("의뢰인", CLIENT.email, CLIENT.password);
  await openContract();
  await say("의뢰인도 서명합니다");
  await p.getByRole("button", { name: "계약서에 서명" }).click();
  await expect(p.getByRole("button", { name: /결제하기$/ })).toBeVisible();
  await say("양측 서명 뒤 결제 대기: 계약 금액을 플랫폼에 예치합니다", 2000);
  await p.getByRole("button", { name: /결제하기$/ }).click();
  const toss = p.frameLocator('iframe[src*="payment-gateway-sandbox.tosspayments.com"]').first();
  await expect(toss.getByText("10,000원").first()).toBeVisible({ timeout: 60_000 });
  await say("토스 테스트 결제창: 일반 카드로 결제합니다(테스트, 실제 돈이 나가지 않습니다)", 3000);
  // 리허설: 사람 없이 결제창까지만 확인하고 끝낸다(DEMO_REHEARSAL=1).
  if (process.env.DEMO_REHEARSAL) {
    await say("", 0);
    await p.waitForTimeout(3000);
    await p.screenshot({ path: `${OUT}/rehearsal-toss.png` });
    await ctx.close();
    console.log(`[리허설 끝] 결제창까지 통과. 프로젝트 ${TITLE}, AI 대기 ${JSON.stringify(cuts)}`);
    return;
  }
  // 결제창이 열린 동안 자막 막대가 결제창 아래를 가리지 않게 비운다.
  await say("", 0);
  console.log(">>> 사람 차례: 열린 브라우저의 토스 결제창에서 일반 카드로 결제를 끝내 주세요. 최대 20분 기다립니다.");
  const payFrom = now();
  await expect(p.getByTestId("contract-status")).toHaveText("작업 중", { timeout: 20 * 60_000 });
  cuts.push([payFrom + 8, now() - 1]);
  await say("결제 완료: 금액이 예치되고 작업 중으로 바뀌었습니다", 2500);
  await p.goto("/me/payments");
  await say("결제 내역", 2000);
  await logout();

  // 7 프리랜서 납품 요청
  await login("새 프리랜서", NEW.email, NEW.password);
  await openContract();
  await say("프리랜서가 작업을 마치고 납품을 요청합니다");
  await p.getByRole("button", { name: "납품 요청" }).click();
  await expect(p.getByTestId("contract-status")).not.toHaveText("작업 중");
  await say("납품 요청을 보냈습니다", 1500);
  await logout();

  // 8 의뢰인 완료 승인과 리뷰
  await login("의뢰인", CLIENT.email, CLIENT.password);
  await openContract();
  await say("의뢰인이 결과물을 확인하고 완료를 승인합니다");
  await p.getByRole("button", { name: "완료 승인" }).click();
  await expect(p.getByTestId("contract-status")).toHaveText("완료");
  await say("완료: 예치금에서 수수료 10%를 뺀 금액이 프리랜서에게 정산됩니다", 2500);
  await p.getByLabel("리뷰 내용").fill("일정 안에 깔끔하게 마무리해 주셨습니다.");
  await say("프리랜서에게 별점과 리뷰를 남깁니다");
  await p.getByRole("button", { name: "리뷰 남기기" }).click();
  await expect(p.getByRole("button", { name: "리뷰 남기기" })).toHaveCount(0);
  await say("리뷰를 남겼습니다", 1500);
  await logout();

  // 9 프리랜서 리뷰와 공개 프로필
  await login("새 프리랜서", NEW.email, NEW.password);
  await openContract();
  await p.getByLabel("리뷰 내용").fill("요구사항을 명확하게 알려 주셔서 작업이 수월했습니다.");
  await say("프리랜서도 의뢰인에게 리뷰를 남깁니다");
  await p.getByRole("button", { name: "리뷰 남기기" }).click();
  await expect(p.getByRole("button", { name: "리뷰 남기기" })).toHaveCount(0);
  await say("양쪽 리뷰가 모두 남았습니다", 2000);
  // 계약 화면에서 본인 이름은 링크가 아니다. 상대방(의뢰인) 이름 링크로 공개 프로필을 연다(2026-12-17 녹화 때 여기서 멈춤).
  await p.getByRole("link", { name: "시험의뢰인" }).first().click();
  await p.waitForURL(/\/users\//, { timeout: 30_000 });
  await expect(p.getByText("평균 별점")).toBeVisible({ timeout: 30_000 });
  await say("공개 프로필: 받은 리뷰와 평균 별점이 보입니다", 3000);

  const video = p.video();
  await ctx.close();
  const raw = await video!.path();
  renameSync(raw, `${OUT}/full.webm`);
  writeFileSync(`${OUT}/cuts.json`, JSON.stringify({ title: TITLE, cuts }, null, 1));
  console.log(`[영상] ${OUT}/full.webm, 자를 구간 ${JSON.stringify(cuts)}`);
});
