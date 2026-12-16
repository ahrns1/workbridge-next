"use server";
// AI 단가 분석(RFP 3.5): 의뢰인이 프로젝트 요구사항을 단위 기능으로 나누고 기능별 단가와 근거, 총액을 받는다. 등록 전(예산 단계)과 등록 뒤(상세 화면) 두 곳에서 쓴다.
// - AI 호출은 서버에서만 한다(Vercel AI SDK). 키(GOOGLE_GENERATIVE_AI_API_KEY)는 서버 환경변수이고 브라우저로 가지 않는다.
// - 응답은 zod 스키마로 검사한다. 형식이 틀리면 저장하지 않고 다시 시도하라고 안내한다.
// - 예산 반영은 프로젝트 수정과 같은 규칙을 지난다(지원자가 생기면 DB 트리거가 막는다).
import "server-only";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { APICallError, RetryError, generateText, Output } from "ai";
import { google, type GoogleLanguageModelOptions } from "@ai-sdk/google";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/auth";
import { MANWON, PROJECT_COLUMNS, isEditableStatus, isUuid, type ProjectRow } from "@/lib/projects";
import { EstimateResult, budgetRange, totalOf, type EstimateItem } from "@/lib/estimate";
import { CATEGORIES, normalizeSkills } from "@/lib/options";
import type { FormState } from "./auth";

const MODEL = process.env.AI_MODEL || "gemini-3.8-flash";
// 주 모델이 붐빌 때 쓰는 대체 모델. 무료 등급이고 thinkingLevel low를 지원한다(2026-12-14 공식 문서 확인).
const FALLBACK_MODEL = process.env.AI_FALLBACK_MODEL || "gemini-3.6-flash";
// 프로젝트마다 하루(최근 24시간) 분석 횟수 상한. 무료 등급 한도와 비용을 지킨다.
const DAILY_LIMIT = 5;
// 등록 전 분석(프로젝트가 아직 없음)은 의뢰인마다 하루 횟수를 센다.
const DRAFT_DAILY_LIMIT = 5;

// AI에 보내는 프로젝트 정보. 등록 전 분석에는 예산이 없다.
type PromptInput = Pick<ProjectRow, "title" | "category" | "skills" | "duration_days" | "description"> & {
  budget_min?: number | null;
  budget_max?: number | null;
};

async function ownProject(id: string): Promise<{ userId: string; project: ProjectRow }> {
  const back = `/projects/${id}/estimate`;
  if (!isUuid(id)) redirect("/me/projects");
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(back)}`);
  const supabase = await createClient();
  const { data } = await supabase.from("project_list").select(PROJECT_COLUMNS).eq("id", id).maybeSingle();
  const project = data as ProjectRow | null;
  if (!project || project.deleted_at || project.client_id !== user.id) redirect(`/projects/${id}?error=forbidden`);
  return { userId: user.id, project };
}

function prompt(p: PromptInput): string {
  return [
    "당신은 한국 IT 외주 시장의 견적 담당자입니다. 아래 프로젝트를 프리랜서 한 명이 맡는다고 보고 견적을 냅니다.",
    "1) 요구사항을 서로 겹치지 않는 단위 기능 3~12개로 나눕니다. 기획, 디자인, 개발, 시험처럼 공정도 필요하면 기능으로 넣습니다.",
    "2) 기능마다 단가(원, 정수)와 근거(예상 작업 시간 x 시간당 단가, 난이도)를 적습니다. 2026년 한국 프리랜서 시장 시세를 기준으로 합니다.",
    "3) summary에는 범위 요약과 견적의 전제(포함하지 않는 것)를 두세 문장으로 적습니다.",
    "모든 글은 한국어로 씁니다. 설명 문장에 없는 기능을 지어내지 않습니다.",
    "",
    `제목: ${p.title}`,
    `카테고리: ${p.category}`,
    `필요 기술: ${p.skills.join(", ")}`,
    `예상 기간: ${p.duration_days}일`,
    ...(p.budget_min && p.budget_max ? [`현재 예산: ${Math.round(p.budget_min / MANWON)}만 원 ~ ${Math.round(p.budget_max / MANWON)}만 원`] : []),
    `설명:\n${p.description}`,
  ].join("\n");
}

// 오류를 두 갈래로 나눈다. 일시 오류(모델이 바쁨 503, 요청 한도 429, 서버 오류 5xx)는 대체 모델로 넘기면 결과가 나온다.
// 영구 오류(잘못된 요청 400, 키 오류 401/403)는 다시 불러도 같으므로 넘기지 않고 로그로 원인을 남긴다.
// 문장이 아니라 라이브러리가 주는 상태 코드로 가린다. 다시 시도 끝의 오류는 마지막 오류를 본다.
function statusOf(e: unknown): number | undefined {
  const last = RetryError.isInstance(e) ? e.lastError : e;
  return APICallError.isInstance(last) ? last.statusCode : undefined;
}

function isBusy(e: unknown): boolean {
  const code = statusOf(e);
  return code === 429 || (code !== undefined && code >= 500);
}

async function callModel(model: string, p: PromptInput, signal: AbortSignal): Promise<EstimateResult> {
  const { output } = await generateText({
    model: google(model),
    output: Output.object({ schema: EstimateResult }),
    prompt: prompt(p),
    // 일시 오류는 라이브러리가 대기 시간을 늘려 가며 다시 부른다.
    maxRetries: 2,
    // 추론을 낮춰(low) 응답을 빠르게 한다. 기본(medium)은 2026-12-14 시험에서 약 3분 걸렸다. gemini-3.8-flash는 minimal을 받지 않는다.
    providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } satisfies GoogleLanguageModelOptions },
    abortSignal: signal,
  });
  return EstimateResult.parse(output);
}

// 주 모델로 분석하고, 붐비면 대체 모델로 한 번 더 부른다. 실패하면 사용자에게 보일 문장을 돌려준다.
async function analyze(p: PromptInput): Promise<{ result: EstimateResult; usedModel: string } | { error: string }> {
  // 두 모델이 함께 쓰는 시간 상한. 서버 함수 상한(180초) 안에 끝나지 않으면 끊고 안내한다.
  const signal = AbortSignal.timeout(170_000);
  // 주 모델은 85초까지만 기다린다. 응답 없이 늘어지면(2026-12-16 18:23, 18:27 두 번 170초 소진) 남은 시간에 대체 모델로 넘긴다.
  const firstSignal = AbortSignal.any([signal, AbortSignal.timeout(85_000)]);
  let result: EstimateResult;
  let usedModel = MODEL;
  try {
    try {
      result = await callModel(MODEL, p, firstSignal);
    } catch (e) {
      // 주 모델의 일시 오류(바쁨, 한도, 서버 오류)나 85초 초과면 다른 무료 모델로 한 번 더 부른다. 모델마다 처리 용량이 따로다.
      const slow = e instanceof Error && e.name === "TimeoutError" && !signal.aborted;
      if ((!isBusy(e) && !slow) || FALLBACK_MODEL === MODEL) throw e;
      console.warn("estimate fallback", MODEL, "->", FALLBACK_MODEL, slow ? "reason=slow" : `status=${statusOf(e)}`);
      usedModel = FALLBACK_MODEL;
      result = await callModel(FALLBACK_MODEL, p, signal);
    }
  } catch (e) {
    console.error("estimate failed", usedModel, `status=${statusOf(e) ?? "none"}`, e instanceof Error ? `${e.name}: ${e.message.slice(0, 300)}` : "unknown");
    if (isBusy(e)) return { error: "지금 AI 서버 두 곳에 요청이 몰려 분석하지 못했습니다. 1~2분 뒤 다시 눌러 주세요." };
    if (e instanceof Error && e.name === "TimeoutError") return { error: "AI 응답이 3분 안에 오지 않아 멈췄습니다. 잠시 뒤 다시 눌러 주세요." };
    return { error: "분석 결과의 형식이 맞지 않거나 AI 응답이 없어 저장하지 않았습니다. 잠시 뒤 다시 시도해 주세요." };
  }
  return { result, usedModel };
}

export async function runEstimate(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = String(fd.get("project_id") ?? "");
  const { userId, project } = await ownProject(id);
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return { error: "AI 분석 설정(서버 키)이 아직 없습니다. 운영자에게 문의해 주세요." };
  }

  const supabase = await createClient();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase.from("ai_estimates").select("id", { count: "exact", head: true })
    .eq("project_id", project.id).gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) return { error: `AI 분석은 프로젝트마다 하루 ${DAILY_LIMIT}번까지 할 수 있습니다. 내일 다시 시도해 주세요.` };

  const done = await analyze(project);
  if ("error" in done) return { error: done.error };
  const { result, usedModel } = done;

  const { data, error } = await supabase.from("ai_estimates").insert({
    project_id: project.id, client_id: userId, model: usedModel,
    summary: result.summary, items: result.items, total_amount: totalOf(result.items),
  }).select("id").single();
  if (error || !data) return { error: "분석 결과를 저장하지 못했습니다. 다시 시도해 주세요." };
  revalidatePath(`/projects/${project.id}/estimate`);
  redirect(`/projects/${project.id}/estimate?id=${data.id}`);
}

export async function applyEstimateBudget(fd: FormData): Promise<void> {
  const id = String(fd.get("project_id") ?? "");
  const estimateId = String(fd.get("estimate_id") ?? "");
  const { userId, project } = await ownProject(id);
  const back = `/projects/${id}/estimate?id=${estimateId}`;
  if (!isUuid(estimateId)) redirect(back);
  if (!isEditableStatus(project.status) || (project.applicant_count ?? 0) > 0) redirect(`${back}&error=locked`);
  const supabase = await createClient();
  const { data: est } = await supabase.from("ai_estimates").select("total_amount")
    .eq("id", estimateId).eq("project_id", id).eq("client_id", userId).maybeSingle();
  if (!est) redirect(back);
  const range = budgetRange(est.total_amount);
  const { error } = await supabase.from("projects")
    .update({ budget_min: range.min * MANWON, budget_max: range.max * MANWON }).eq("id", id).eq("client_id", userId);
  if (error) redirect(`${back}&error=locked`);
  revalidatePath(`/projects/${id}`);
  revalidatePath("/projects");
  redirect(`/projects/${id}?updated=1`);
}

export type DraftEstimate = {
  error?: string;
  summary?: string;
  items?: EstimateItem[];
  total?: number;
  min?: number; // 만 원
  max?: number;
};

// 등록 전 AI 단가 분석: 등록 3단계(일정과 예산)에서 지금까지 적은 기본 정보, 필요 기술, 예상 기간으로 분석한다.
// 결과는 프로젝트 없이 의뢰인 본인 이름으로 저장하고(구조 검사를 통과한 것만), 화면은 예산 칸을 채운다.
export async function runDraftEstimate(input: {
  title: string; description: string; category: string; skills: string[]; duration_days: number;
}): Promise<DraftEstimate> {
  const user = await getUser();
  if (!user) return { error: "로그인이 필요합니다." };
  const supabase = await createClient();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (me?.role !== "client") return { error: "AI 단가 분석은 의뢰인만 쓸 수 있습니다." };

  const title = String(input?.title ?? "").trim();
  const description = String(input?.description ?? "").trim();
  const category = String(input?.category ?? "");
  const skills = normalizeSkills(Array.isArray(input?.skills) ? input.skills.map(String) : []);
  const duration = Number(input?.duration_days);
  if (!title || title.length > 100 || !description || description.length > 5000) return { error: "1단계의 제목과 설명을 먼저 적어 주세요." };
  if (!(CATEGORIES as readonly string[]).includes(category)) return { error: "1단계의 카테고리를 먼저 골라 주세요." };
  if (skills.length === 0) return { error: "2단계의 필요한 기술을 먼저 골라 주세요." };
  if (!Number.isInteger(duration) || duration < 1 || duration > 365) return { error: "예상 기간(1~365일)을 먼저 적어 주세요." };
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return { error: "AI 분석 설정(서버 키)이 아직 없습니다. 운영자에게 문의해 주세요." };

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase.from("ai_estimates").select("id", { count: "exact", head: true })
    .eq("client_id", user.id).is("project_id", null).gte("created_at", since);
  if ((count ?? 0) >= DRAFT_DAILY_LIMIT) return { error: `등록 전 AI 분석은 하루 ${DRAFT_DAILY_LIMIT}번까지 할 수 있습니다. 예산을 직접 적고 등록한 뒤 상세 화면에서 분석할 수 있습니다.` };

  const done = await analyze({ title, description, category, skills, duration_days: duration });
  if ("error" in done) return { error: done.error };
  const total = totalOf(done.result.items);
  const { error } = await supabase.from("ai_estimates").insert({
    project_id: null, client_id: user.id, model: done.usedModel,
    summary: done.result.summary, items: done.result.items, total_amount: total,
  });
  if (error) return { error: "분석 결과를 저장하지 못했습니다. 다시 시도해 주세요." };
  const range = budgetRange(total);
  return { summary: done.result.summary, items: done.result.items, total, min: range.min, max: range.max };
}
