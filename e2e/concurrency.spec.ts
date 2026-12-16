// 동시 실행 시험(2026-12-16): U01 같은 프로젝트의 지원 두 건을 같은 순간에 수락, U02 지원 등록과 수락을 같은 순간에 실행.
// 화면 대신 앱과 같은 공개 키와 사용자 로그인으로 DB API를 동시에 부른다(서버 함수와 같은 RLS, 같은 DB 함수).
// 회차마다 새 프로젝트를 만든다. 제목 앞 "E2E-"로 찾아 시험 뒤 지운다.
import { test, expect } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync, existsSync } from "node:fs";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const ROUNDS = 5;
const ROUNDS_RACE = 20;
const RUN = `E2E-${new Date().toISOString().slice(5, 19).replace(/[-:T]/g, "")}`;

async function login(prefix: string): Promise<SupabaseClient> {
  const sb = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await sb.auth.signInWithPassword({ email: process.env[`${prefix}_EMAIL`]!, password: process.env[`${prefix}_PASSWORD`]! });
  if (error) throw error;
  return sb;
}

async function newProject(client: SupabaseClient, label: string): Promise<string> {
  const { data: u } = await client.auth.getUser();
  const { data, error } = await client.from("projects").insert({
    client_id: u.user!.id, title: `${RUN}-${label}`, description: "동시 실행 자동 시험용입니다.", category: "웹 개발",
    skills: ["React"], budget_min: 1000000, budget_max: 2000000, duration_days: 10,
    recruit_end_at: new Date(Date.now() + 5 * 86400_000).toISOString(),
  }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

// 사용자 ID는 미리 받아 둔다. 경쟁 시험에서 인증 서버 왕복이 지원 요청만 늦추지 않게 한다.
const ids = new Map<SupabaseClient, string>();
async function userId(sb: SupabaseClient): Promise<string> {
  if (!ids.has(sb)) ids.set(sb, (await sb.auth.getUser()).data.user!.id);
  return ids.get(sb)!;
}

async function applyTo(free: SupabaseClient, projectId: string) {
  const uid = await userId(free);
  return free.from("applications").insert({
    project_id: projectId, freelancer_id: uid, cover_letter: "동시 실행 시험", proposed_amount: 1500000, proposed_days: 10,
  }).select("id").single();
}

async function state(client: SupabaseClient, projectId: string) {
  const [{ data: apps }, { data: contracts }, { data: proj }] = await Promise.all([
    client.from("applications").select("status").eq("project_id", projectId),
    client.from("contracts").select("id").eq("project_id", projectId),
    client.from("projects").select("status").eq("id", projectId).single(),
  ]);
  const count = (s: string) => (apps ?? []).filter((a) => a.status === s).length;
  return { accepted: count("accepted"), pending: count("pending"), total: (apps ?? []).length, contracts: (contracts ?? []).length, project: proj?.status };
}

test.describe.serial("동시 실행", () => {
  let client: SupabaseClient, free1: SupabaseClient, free2: SupabaseClient;
  test.beforeAll(async () => {
    [client, free1, free2] = await Promise.all([login("E2E_CLIENT"), login("E2E_FREE1"), login("E2E_FREE2")]);
    await Promise.all([userId(free1), userId(free2)]);
  });

  test(`U01 지원 두 건 동시 수락: ${ROUNDS}회 모두 수락 1건, 계약 1건`, async () => {
    for (let i = 1; i <= ROUNDS; i++) {
      const pid = await newProject(client, `U01-${i}`);
      const [a1, a2] = await Promise.all([applyTo(free1, pid), applyTo(free2, pid)]);
      expect(a1.error).toBeNull();
      expect(a2.error).toBeNull();
      const results = await Promise.all([
        client.rpc("decide_application", { p_application_id: a1.data!.id, p_accept: true }),
        client.rpc("decide_application", { p_application_id: a2.data!.id, p_accept: true }),
      ]);
      const ok = results.filter((r) => !r.error && r.data === "accepted").length;
      const s = await state(client, pid);
      console.log(`U01 ${i}회: 응답 accepted=${ok}, 결과 ${JSON.stringify(s)}, 응답 ${JSON.stringify(results.map((r) => r.error?.code ?? r.data))}`);
      expect(ok).toBe(1);
      expect(s.accepted).toBe(1);
      expect(s.contracts).toBe(1);
      expect(s.pending).toBe(0);
      expect(s.project).toBe("contract_pending");
    }
  });

  test(`U02 지원 등록과 수락 경쟁: 0~40ms 무작위 지연 ${ROUNDS_RACE}회, 어느 순서든 수락 1건, 대기 지원 0건`, async () => {
    const branch = { lateRejected: 0, lateInserted: 0 };
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    for (let i = 1; i <= ROUNDS_RACE; i++) {
      const pid = await newProject(client, `U02-${i}`);
      const a1 = await applyTo(free1, pid);
      expect(a1.error).toBeNull();
      const [late, decided] = await Promise.all([
        sleep(Math.random() * 40).then(() => applyTo(free2, pid)),
        sleep(Math.random() * 40).then(() => client.rpc("decide_application", { p_application_id: a1.data!.id, p_accept: true })),
      ]);
      const s = await state(client, pid);
      if (late.error) branch.lateRejected++; else branch.lateInserted++;
      console.log(`U02 ${i}회: 늦은 지원 ${late.error ? "거부 " + late.error.code : "등록됨"}, 수락 ${decided.error?.code ?? decided.data}, 결과 ${JSON.stringify(s)}`);
      expect(decided.error).toBeNull();
      expect(s.accepted).toBe(1);
      expect(s.contracts).toBe(1);
      expect(s.pending).toBe(0);
      if (!late.error) {
        const { data } = await client.from("applications").select("status").eq("id", late.data!.id).single();
        expect(data?.status).toBe("auto_rejected");
      }
    }
    console.log(`U02 갈래: 수락이 먼저(늦은 지원 거부) ${branch.lateRejected}회, 지원이 먼저(등록 뒤 자동 거절) ${branch.lateInserted}회`);
  });
});
