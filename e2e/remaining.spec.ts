// 남은 사람 시험의 화면 자동화(2026-12-16): P15 직접 거절, P16 모집 마감, U05 자동 거절,
// Q15 서명 전 계약 취소, Q16 금액 거부. 배포 주소에서 시험 전용 계정 3개(의뢰인 1, 프리랜서 2)로 누른다.
// 화면 글자는 앱 코드의 문구 상수와 같다. 만든 시험 데이터는 제목 앞의 "E2E-"로 찾아 시험 뒤 지운다.
import { test, expect, type Browser, type Page } from "@playwright/test";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};
const ACCOUNTS = {
  client: { email: env("E2E_CLIENT_EMAIL"), password: env("E2E_CLIENT_PASSWORD"), name: "시험의뢰인" },
  free1: { email: env("E2E_FREE1_EMAIL"), password: env("E2E_FREE1_PASSWORD"), name: "시험프리랜서1" },
  free2: { email: env("E2E_FREE2_EMAIL"), password: env("E2E_FREE2_PASSWORD"), name: "시험프리랜서2" },
};
type Who = keyof typeof ACCOUNTS;
const RUN = `E2E-${new Date().toISOString().slice(5, 19).replace(/[-:T]/g, "")}`;

async function open(browser: Browser, who: Who): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  const a = ACCOUNTS[who];
  await page.goto("/login");
  await page.getByLabel("이메일").fill(a.email);
  await page.getByLabel("비밀번호").fill(a.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "내 메뉴" })).toBeVisible();
  return page;
}

function kstDate(daysAhead: number): string {
  const d = new Date(Date.now() + 9 * 3600_000 + daysAhead * 86400_000);
  return d.toISOString().slice(0, 10);
}

async function createProject(client: Page, label: string): Promise<{ id: string; title: string }> {
  const title = `${RUN}-${label}`;
  await client.goto("/projects/new");
  await client.getByLabel("제목 (필수)").fill(title);
  await client.getByRole("radio", { name: "웹 개발" }).check();
  await client.getByLabel("설명 (필수)").fill("자동 시험용 프로젝트입니다. 시험이 끝나면 지웁니다.");
  // 등록 순서: 1 기본 정보, 2 필요 기술, 3 일정과 예산(예산 단계에 AI 예산 추정 상자)
  await client.getByRole("button", { name: "다음" }).click();
  await client.getByRole("checkbox", { name: "React", exact: true }).check();
  await client.getByRole("button", { name: "다음" }).click();
  await expect(client.getByRole("button", { name: "AI로 예산 추정" })).toBeVisible();
  await client.getByLabel("예상 기간 (일, 필수)").fill("10");
  await client.getByLabel("최소 예산 (만 원, 필수)").fill("100");
  await client.getByLabel("최대 예산 (만 원, 필수)").fill("200");
  await client.getByLabel("모집 마감일 (필수)").fill(kstDate(5));
  await client.getByRole("button", { name: "등록하기" }).click();
  await expect(client.getByText("프로젝트를 등록했습니다.")).toBeVisible();
  const id = new URL(client.url()).pathname.split("/")[2];
  return { id, title };
}

async function apply(free: Page, projectId: string) {
  await free.goto(`/projects/${projectId}`);
  await free.getByRole("link", { name: "지원하기" }).click();
  await free.getByLabel("자기소개").fill("자동 시험 지원서입니다.");
  await free.getByLabel("예상 단가(만 원)").fill("150");
  await free.getByLabel("예상 기간(일)").fill("10");
  await free.getByRole("button", { name: "지원서 제출" }).click();
  await free.waitForURL(/\/me\/applications/);
}

async function decide(client: Page, projectId: string, who: Who, button: "수락" | "거절") {
  await client.goto(`/me/projects/${projectId}`);
  const card = client.locator("li").filter({ hasText: ACCOUNTS[who].name }).filter({ has: client.getByRole("button", { name: button }) });
  await card.getByRole("button", { name: button }).click();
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

test.describe.serial("남은 사람 시험 자동화", () => {
  let client: Page, free1: Page, free2: Page;

  test.beforeAll(async ({ browser }) => {
    client = await open(browser, "client");
    free1 = await open(browser, "free1");
    free2 = await open(browser, "free2");
  });

  test("P15 직접 거절: 거절 알림과 거절됨 상태", async () => {
    const p = await createProject(client, "P15");
    await apply(free1, p.id);
    await decide(client, p.id, "free1", "거절");
    await expect(client.getByText("지원을 거절했습니다.")).toBeVisible();
    await expectNotice(free1, p.title, "지원이 거절되었습니다.");
    await expectApplicationStatus(free1, p.title, "거절됨");
  });

  test("P16 모집 마감: 마감 알림과 모집 마감으로 종료 상태", async () => {
    const p = await createProject(client, "P16");
    await apply(free1, p.id);
    await client.goto(`/me/projects/${p.id}`);
    await client.getByRole("button", { name: "모집 마감" }).click();
    await expect(client.getByText("모집을 마감했습니다. 대기 중이던 지원은 모두 거절했습니다.")).toBeVisible();
    await expectNotice(free1, p.title, "모집이 마감되어 지원이 종료되었습니다.");
    await expectApplicationStatus(free1, p.title, "모집 마감으로 종료");
  });

  test("U05 자동 거절: 한 명 수락 때 다른 지원자 자동 마감과 알림", async () => {
    const p = await createProject(client, "U05");
    await apply(free1, p.id);
    await apply(free2, p.id);
    await decide(client, p.id, "free1", "수락");
    await expect(client.getByText("지원을 수락했습니다. 나머지 대기 지원은 자동으로 거절했습니다. 계약 단계로 넘어갑니다.")).toBeVisible();
    await expect(client.getByText("거래 단계: 계약 대기")).toBeVisible();
    await expectNotice(free2, p.title, "다른 지원자가 수락되어 지원이 마감되었습니다.");
    await expectApplicationStatus(free2, p.title, "다른 지원자 수락으로 마감");
    await expectApplicationStatus(free1, p.title, "수락됨");
  });

  test("Q15 서명 전 계약 취소: 계약과 프로젝트 취소, 프리랜서 알림", async () => {
    const p = await createProject(client, "Q15");
    await apply(free1, p.id);
    await decide(client, p.id, "free1", "수락");
    await client.getByRole("link", { name: "계약 진행하기" }).click();
    await client.waitForURL(/\/contracts\//);
    await client.getByRole("button", { name: "계약 취소" }).click();
    await expect(client.getByText("계약을 취소했습니다. 프로젝트도 취소되었습니다.")).toBeVisible();
    await expect(client.getByTestId("contract-status")).toHaveText("취소");
    await expectNotice(free1, p.title, "의뢰인이 계약을 취소했습니다.");
  });

  test("Q16 금액 거부: 의뢰인 알림, 프로젝트 다시 모집 중", async () => {
    const p = await createProject(client, "Q16");
    await apply(free1, p.id);
    await decide(client, p.id, "free1", "수락");
    await client.getByRole("link", { name: "계약 진행하기" }).click();
    await client.waitForURL(/\/contracts\//);
    await client.getByLabel("합의 금액(만 원)").fill("150");
    await client.getByLabel("작업 기간(일)").fill("10");
    await client.getByRole("button", { name: "이 금액으로 제시" }).click();
    await expect(client.getByText("합의 금액을 제시했습니다. 프리랜서에게 알림이 갔습니다.")).toBeVisible();
    await openContract(free1, p.title);
    await free1.getByRole("button", { name: "거부" }).click();
    await expect(free1.getByText("금액을 거부했습니다. 이 지원은 거절 처리되고 프로젝트는 다시 모집 중이 됩니다.")).toBeVisible();
    await expectNotice(client, p.title, "프리랜서가 금액을 거부했습니다. 프로젝트가 다시 모집 중입니다.");
    await client.goto(`/projects/${p.id}`);
    await expect(client.getByText("모집 중").first()).toBeVisible();
  });
});
