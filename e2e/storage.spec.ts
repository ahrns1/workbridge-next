// Storage 이미지 올리기(2026-12-16): 배포 주소에서 프로필 이미지를 올리고 저장해 공개 주소와 공개 프로필에 보이는지 본다.
// 버킷 정책이 남의 폴더 쓰기를 막는지도 본다. 끝나면 프로필 이미지 주소를 비운다(파일은 남는다, 아래 설명).
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, existsSync } from "node:fs";
import { deflateSync } from "node:zlib";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

// 8x8 단색 PNG를 만든다(외부 파일 없이).
function png(): Buffer {
  const crc = (b: Buffer) => {
    let c = ~0;
    for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    return ~c >>> 0;
  };
  const chunk = (t: string, d: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(8, 0); ihdr.writeUInt32BE(8, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(8 * (1 + 8 * 3));
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) raw.set([65, 71, 110], y * 25 + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

test("Storage 프로필 이미지 올리기, 공개 주소, 공개 프로필 표시, 남의 폴더 차단", async ({ page, request }) => {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const { data: login, error } = await sb.auth.signInWithPassword({ email: process.env.E2E_FREE1_EMAIL!, password: process.env.E2E_FREE1_PASSWORD! });
  expect(error).toBeNull();
  const uid = login.user!.id;

  await page.goto("/login");
  await page.getByLabel("이메일").fill(process.env.E2E_FREE1_EMAIL!);
  await page.getByLabel("비밀번호").fill(process.env.E2E_FREE1_PASSWORD!);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("link", { name: "내 지원 현황" })).toBeVisible();

  await page.goto("/me/profile");
  // 화면 스크립트가 붙기 전에 파일을 넣으면 변경 이벤트를 놓친다(2026-12-16 재현). 요청이 멎을 때까지 기다린다.
  await page.waitForLoadState("networkidle");
  await page.setInputFiles("#avatar", { name: "e2e.png", mimeType: "image/png", buffer: png() });
  const preview = page.getByAltText("프로필 이미지 미리 보기");
  await expect(preview).toHaveAttribute("src", new RegExp(`/storage/v1/object/public/avatars/${uid}/\\d+\\.png$`));
  const url = (await preview.getAttribute("src"))!;
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("프로필을 저장했습니다.")).toBeVisible();

  const img = await request.get(url);
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toContain("image/png");

  await page.goto(`/users/${uid}`);
  await expect(page.locator(`img[src="${url}"]`)).toBeVisible();

  const other = process.env.E2E_FREE2_ID!;
  const denied = await sb.storage.from("avatars").upload(`${other}/e2e-${Date.now()}.png`, png(), { contentType: "image/png" });
  expect(denied.error).not.toBeNull();

  // 올린 파일은 지우지 못한다. 버킷에 본인 파일 조회(SELECT) 정책이 없어 Storage API 삭제가 파일을 찾지 못하고
  // 오류 없이 0건을 지운다(2026-12-16 확인). 시험 계정 폴더에 회차마다 74바이트 파일 1개가 남는다.
  const reset = await sb.from("profiles").update({ avatar_url: null }).eq("id", uid);
  expect(reset.error).toBeNull();
});

// 포트폴리오 이미지(RFP 5, 2026-12-16): 2장 올리고 저장, 공개 프로필 표시, 남의 폴더 차단,
// 1장 빼고 저장하면 파일도 지워지는지, 끝에 모두 빼서 시험 계정 폴더를 비운다.
test("Storage 포트폴리오 이미지 올리기, 공개 프로필 표시, 남의 폴더 차단, 빼면 파일 삭제", async ({ page, request }) => {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const { data: login, error } = await sb.auth.signInWithPassword({ email: process.env.E2E_FREE1_EMAIL!, password: process.env.E2E_FREE1_PASSWORD! });
  expect(error).toBeNull();
  const uid = login.user!.id;
  const files = async () => ((await sb.storage.from("portfolios").list(uid)).data ?? []).filter((f) => f.name !== ".emptyFolderPlaceholder");

  await page.goto("/login");
  await page.getByLabel("이메일").fill(process.env.E2E_FREE1_EMAIL!);
  await page.getByLabel("비밀번호").fill(process.env.E2E_FREE1_PASSWORD!);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("link", { name: "내 지원 현황" })).toBeVisible();

  await page.goto("/me/profile");
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("포트폴리오 이미지 올리기")).toBeEnabled();
  const before = (await files()).length;
  await page.getByLabel("포트폴리오 이미지 올리기").setInputFiles([
    { name: "p1.png", mimeType: "image/png", buffer: png() },
    { name: "p2.png", mimeType: "image/png", buffer: png() },
  ]);
  const thumbs = page.getByRole("list", { name: "올린 포트폴리오 이미지" }).getByRole("img");
  await expect(thumbs).toHaveCount(before + 2);
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("프로필을 저장했습니다.")).toBeVisible();
  const urls = await thumbs.evaluateAll((els) => els.map((e) => (e as HTMLImageElement).src));
  for (const u of urls) {
    expect(u).toMatch(new RegExp(`/storage/v1/object/public/portfolios/${uid}/[A-Za-z0-9._-]+$`));
    expect((await request.get(u)).status()).toBe(200);
  }

  await page.goto(`/users/${uid}`);
  await expect(page.getByRole("heading", { name: "포트폴리오 이미지" })).toBeVisible();
  for (const u of urls) await expect(page.locator(`img[src="${u}"]`)).toBeVisible();

  const denied = await sb.storage.from("portfolios").upload(`${process.env.E2E_FREE2_ID}/e2e-${Date.now()}.png`, png(), { contentType: "image/png" });
  expect(denied.error).not.toBeNull();

  // 1장 빼고 저장하면 그 파일이 버킷에서 지워진다.
  await page.goto("/me/profile");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "포트폴리오 이미지 1 빼기" }).click();
  await expect(thumbs).toHaveCount(before + 1);
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("프로필을 저장했습니다.")).toBeVisible();
  // 공개 주소는 CDN 캐시로 잠시 200일 수 있어 버킷 목록으로 판정한다.
  expect(await files()).toHaveLength(before + 1);

  // 정리: 남은 이미지를 모두 빼고 저장한다. 시험 계정 폴더가 빈다.
  await page.goto("/me/profile");
  await page.waitForLoadState("networkidle");
  while (await page.getByRole("button", { name: /포트폴리오 이미지 \d+ 빼기/ }).count()) {
    await page.getByRole("button", { name: /포트폴리오 이미지 \d+ 빼기/ }).first().click();
  }
  await expect(page.getByRole("list", { name: "올린 포트폴리오 이미지" })).toHaveCount(0);
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("프로필을 저장했습니다.")).toBeVisible();
  expect(await files()).toHaveLength(0);
});

// Storage 직접 올리기 상한(2026-12-16 검수 반영): 본인 폴더에는 파일 12개까지만 올라간다. 끝에 모두 지운다.
test("Storage 포트폴리오 버킷 본인 폴더 파일 12개 상한", async () => {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const { data: login, error } = await sb.auth.signInWithPassword({ email: process.env.E2E_FREE1_EMAIL!, password: process.env.E2E_FREE1_PASSWORD! });
  expect(error).toBeNull();
  const uid = login.user!.id;
  const names: string[] = [];
  try {
    for (let i = 0; i < 12; i++) {
      const path = `${uid}/cap-${Date.now()}-${i}.png`;
      const up = await sb.storage.from("portfolios").upload(path, png(), { contentType: "image/png" });
      expect(up.error).toBeNull();
      names.push(path);
    }
    const over = await sb.storage.from("portfolios").upload(`${uid}/cap-${Date.now()}-x.png`, png(), { contentType: "image/png" });
    expect(over.error).not.toBeNull();
  } finally {
    if (names.length) await sb.storage.from("portfolios").remove(names);
    const left = ((await sb.storage.from("portfolios").list(uid)).data ?? []).filter((f) => f.name !== ".emptyFolderPlaceholder");
    expect(left).toHaveLength(0);
  }
});
