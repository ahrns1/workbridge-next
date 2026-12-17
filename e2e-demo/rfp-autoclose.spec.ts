// RFP 답변 페이지의 "마감일이 지나면 자동 마감" 칸에 붙일 실제 동작 결과(2026-12-17).
// 시험 의뢰인이 화면에서 프로젝트를 등록하고, 시험 프리랜서가 지원한 뒤, 모집 마감 시각만 DB에서 약 2분 뒤로 당긴다.
// 그 뒤 1분마다 도는 pg_cron 작업(workflow.close_expired)이 실제로 마감하는지 기다려 화면과 DB 기록을 남긴다.
// 화면 아래 띠의 시각은 그 순간의 실제 값이다(촬영 때 더한 표시, 앱 화면 글자는 바꾸지 않는다).
// 결과: public/rfp/media/S42.png(마감 전 지원 현황), S43.png(마감 뒤 지원 현황), S44.png(마감 알림).
// 정리: npx supabase db query --remote --yes -f supabase/tests/e2e_acceptance_cleanup.sql
// 실행: npx playwright test -c playwright.demo.config.ts rfp-autoclose
import { test, expect, type Browser, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 없음: .env.test.local 확인`);
  return v;
};
const STAMP = new Date().toISOString().slice(5, 19).replace(/[-:T]/g, "");
const TITLE = `E2E-${STAMP}-AUTOCLOSE`;
const OUT = "public/rfp/media";
const kst = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().replace("T", " ").slice(0, 19) + " KST";

function sqlJson(query: string): Record<string, unknown>[] {
  const out = execFileSync("npx", ["supabase", "db", "query", "--remote", "--yes", "--output-format", "json", query], { encoding: "utf8" });
  const j = JSON.parse(out.slice(out.indexOf("{")));
  return (j.rows ?? j.result ?? j.data ?? []) as Record<string, unknown>[];
}

async function ctxPage(browser: Browser): Promise<Page> {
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
async function stampShot(page: Page, id: string, text: string) {
  await page.evaluate((t) => {
    document.getElementById("shot-stamp")?.remove();
    const st = document.createElement("style");
    st.textContent = "input[type=email],input[name=email],[data-demo-mask]{filter:blur(6px)}";
    document.head.appendChild(st);
    const d = document.createElement("div");
    d.id = "shot-stamp";
    d.textContent = t;
    d.setAttribute("style", "position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#202124;color:#fff;font:600 14px/1.6 monospace;padding:6px 12px");
    document.body.appendChild(d);
  }, text);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${id}.png` });
  console.log(`[캡처] ${id}.png ${page.url()}`);
}
const kstDate = (days: number) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);

test("자동 마감: 마감 시각이 지나면 cron이 프로젝트를 마감하고 대기 지원을 종료", async ({ browser }) => {
  test.setTimeout(15 * 60_000);
  const client = await ctxPage(browser);
  const free1 = await ctxPage(browser);
  await login(client, env("E2E_CLIENT_EMAIL"), env("E2E_CLIENT_PASSWORD"));
  await login(free1, env("E2E_FREE1_EMAIL"), env("E2E_FREE1_PASSWORD"));

  await client.goto("/projects/new");
  await client.getByLabel("제목 (필수)").fill(TITLE);
  await client.getByRole("radio", { name: "웹 개발" }).check();
  await client.getByLabel("설명 (필수)").fill("자동 마감 증거 캡처용 시험 프로젝트입니다. 캡처 뒤 지웁니다.");
  await client.getByRole("button", { name: "다음" }).click();
  await client.getByRole("checkbox", { name: "React", exact: true }).check();
  await client.getByRole("button", { name: "다음" }).click();
  await client.getByLabel("예상 기간 (일, 필수)").fill("10");
  await client.getByLabel("최소 예산 (만 원, 필수)").fill("100");
  await client.getByLabel("최대 예산 (만 원, 필수)").fill("200");
  await client.getByLabel("모집 마감일 (필수)").fill(kstDate(5));
  await client.getByRole("button", { name: "등록하기" }).click();
  await expect(client.getByText("프로젝트를 등록했습니다.")).toBeVisible();
  const pid = new URL(client.url()).pathname.split("/")[2];

  // 모집 마감 시각만 약 2분 뒤로 당긴다(지원 전에 바꾼다. 지원자가 생기면 일정이 잠긴다).
  const set = sqlJson(`update public.projects set recruit_end_at = date_trunc('minute', now()) + interval '2 minutes' where id = '${pid}' returning recruit_end_at::text`);
  const deadline = String(set[0]?.recruit_end_at);
  console.log(`프로젝트 ${pid.slice(0, 8)} 마감 시각을 ${deadline}로 당김`);

  await free1.goto(`/projects/${pid}`);
  await free1.getByRole("link", { name: "지원하기" }).click();
  await free1.getByLabel("자기소개").fill("자동 마감 증거 캡처용 시험 지원서입니다.");
  await free1.getByLabel("예상 단가(만 원)").fill("150");
  await free1.getByLabel("예상 기간(일)").fill("10");
  await free1.getByRole("button", { name: "지원서 제출" }).click();
  await free1.waitForURL(/\/me\/applications/);
  const row = free1.locator("li").filter({ hasText: TITLE });
  await expect(row.getByTestId("application-status")).not.toHaveText("모집 마감으로 종료");
  const statusBefore = await row.getByTestId("application-status").textContent();
  await row.scrollIntoViewIfNeeded();
  await stampShot(free1, "S42", `마감 전 | 촬영 ${kst(Date.now())} | DB의 모집 마감 시각 ${deadline} | 지원 상태 "${statusBefore}"`);

  // cron이 실제로 마감할 때까지 기다린다(사람이나 시험 코드는 마감 함수를 부르지 않는다).
  let closed: Record<string, unknown> | undefined;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 15_000));
    const r = sqlJson(`select status, updated_at::text from public.projects where id = '${pid}'`)[0];
    if (r && r.status !== "recruiting") { closed = r; break; }
  }
  expect(closed, "10분 안에 자동 마감되지 않음").toBeTruthy();
  console.log(`프로젝트 상태 ${closed!.status}, 바뀐 시각 ${closed!.updated_at}`);
  const runs = sqlJson(`select d.status, d.start_time::text, d.end_time::text from cron.job_run_details d join cron.job j on j.jobid = d.jobid where j.jobname = 'workbridge-close-expired' and d.start_time <= '${closed!.updated_at}'::timestamptz + interval '1 second' order by d.start_time desc limit 1`);
  console.log(`그 직전 cron 실행: ${JSON.stringify(runs[0])}`);
  const apps = sqlJson(`select status, updated_at::text from public.applications where project_id = '${pid}'`);
  console.log(`지원 상태: ${JSON.stringify(apps)}`);
  const notes = sqlJson(`select type, created_at::text from public.notifications where project_id = '${pid}' order by created_at`);
  console.log(`알림: ${JSON.stringify(notes)}`);

  await free1.goto("/me/applications");
  const row2 = free1.locator("li").filter({ hasText: TITLE });
  await expect(row2.getByTestId("application-status")).toHaveText("모집 마감으로 종료");
  await row2.scrollIntoViewIfNeeded();
  await stampShot(free1, "S43", `마감 뒤 | 촬영 ${kst(Date.now())} | DB의 모집 마감 시각 ${deadline} | cron이 바꾼 시각 ${closed!.updated_at}`);

  await free1.goto("/notifications");
  const note = free1.locator("li").filter({ hasText: TITLE }).first();
  await expect(note).toBeVisible();
  await note.scrollIntoViewIfNeeded();
  await stampShot(free1, "S44", `마감 알림 | 촬영 ${kst(Date.now())} | 알림 생성 ${String(notes.at(-1)?.created_at)}`);
});
