"use server";
// 프로젝트 등록, 수정, 소프트 삭제(RFP 3.2.1). 서버에서 세션과 입력을 다시 검사하고,
// DB에서는 RLS(의뢰인만 등록, 본인만 수정)와 트리거(지원자가 있으면 예산과 일정 잠금, 계약 뒤 잠금)가 다시 막는다.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUser, getProfile, isProfileComplete } from "@/lib/auth";
import { CATEGORIES, normalizeSkills } from "@/lib/options";
import {
  BUDGET_MAX_MANWON, MANWON, PROJECT_COLUMNS, endOfDayKst, isEditableStatus, startOfDayKst, toDateInput, todayKst,
  type ProjectRow,
} from "@/lib/projects";
import type { FormState } from "./auth";

type LockedKey = "budget_min" | "budget_max" | "recruit_start_at" | "recruit_end_at";

type Fields = {
  title: string;
  description: string;
  category: string;
  skills: string[];
  budget_min: number;
  budget_max: number;
  duration_days: number;
  recruit_start_at: string;
  recruit_end_at: string;
};

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function int(fd: FormData, key: string, min: number, max: number): number | null {
  const raw = str(fd, key);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

// 세 단계의 입력을 한 번에 검사한다. 틀린 단계 번호를 같이 돌려줘 화면이 그 단계를 연다.
// 수정할 때는 original(원래 날짜)을 넘긴다. 바꾸지 않은 날짜는 "오늘 이후" 검사를 하지 않는다.
// 일정이 잠긴 수정(지원자 있음)은 예산과 날짜를 읽지 않고 돌려주지 않는다. 호출하는 쪽이 원래 값을 둔다.
type Original = { start: string; end: string; locked: boolean };

function readFields(fd: FormData, original?: Original): { fields?: Partial<Fields> & Omit<Fields, LockedKey>; error?: string; step?: number } {
  const title = str(fd, "title");
  const description = str(fd, "description");
  const category = str(fd, "category");
  if (!title || title.length > 100) return { error: "제목을 1~100자로 적어 주세요.", step: 1 };
  if (!(CATEGORIES as readonly string[]).includes(category)) return { error: "카테고리를 골라 주세요.", step: 1 };
  if (!description || description.length > 5000) return { error: "설명을 1~5000자로 적어 주세요.", step: 1 };

  const duration = int(fd, "duration_days", 1, 365);
  if (duration === null) return { error: "예상 기간은 1~365일로 적어 주세요.", step: 2 };

  let schedule: Pick<Fields, LockedKey> | null = null;
  if (!original?.locked) {
    const budgetMin = int(fd, "budget_min", 1, BUDGET_MAX_MANWON);
    const budgetMax = int(fd, "budget_max", 1, BUDGET_MAX_MANWON);
    if (budgetMin === null || budgetMax === null) return { error: `예산은 1~${BUDGET_MAX_MANWON.toLocaleString("ko-KR")}만 원 사이 정수로 적어 주세요.`, step: 2 };
    if (budgetMax < budgetMin) return { error: "최대 예산은 최소 예산보다 작을 수 없습니다.", step: 2 };
    const startDate = str(fd, "recruit_start");
    const endDate = str(fd, "recruit_end");
    const start = startOfDayKst(startDate);
    const end = endOfDayKst(endDate);
    if (!start || !end) return { error: "모집 시작일과 마감일을 골라 주세요.", step: 2 };
    const today = todayKst();
    if (startDate !== original?.start && startDate < today) return { error: "모집 시작일은 오늘 이후로 골라 주세요.", step: 2 };
    if (endDate < startDate) return { error: "마감일은 시작일과 같거나 뒤여야 합니다.", step: 2 };
    if (endDate !== original?.end && endDate < today) return { error: "마감일은 오늘 이후로 골라 주세요.", step: 2 };
    schedule = { budget_min: budgetMin * MANWON, budget_max: budgetMax * MANWON, recruit_start_at: start, recruit_end_at: end };
  }

  const picked = fd.getAll("skills").map(String);
  const custom = str(fd, "skills_custom").split(",");
  const skills = normalizeSkills([...picked, ...custom]);
  if (skills.length === 0) return { error: "필요한 기술을 하나 이상 골라 주세요.", step: 3 };

  return { fields: { title, description, category, skills, duration_days: duration, ...schedule } };
}

// DB가 막은 이유를 사용자 말로 바꾼다. 원문은 화면에 내보내지 않는다.
function dbMessage(message: string): string {
  if (message.includes("locked after the first application")) return "지원자가 있어 예산과 모집 일정은 바꿀 수 없습니다.";
  if (message.includes("locked after a contract")) return "계약이 시작된 프로젝트는 고칠 수 없습니다.";
  if (message.includes("deleted only before a contract")) return "계약이 시작된 프로젝트는 삭제할 수 없습니다.";
  if (message.includes("row-level security")) return "이 작업을 할 권한이 없습니다.";
  return "저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
}

export type ProjectFormState = FormState & { step?: number };

export async function createProject(_prev: ProjectFormState, fd: FormData): Promise<ProjectFormState> {
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/projects/new")}`);
  const profile = await getProfile(user.id);
  if (!profile?.role) redirect(`/onboarding/role?next=${encodeURIComponent("/projects/new")}`);
  if (profile.role !== "client") return { error: "프로젝트 등록은 의뢰인만 할 수 있습니다." };
  if (!isProfileComplete(profile)) redirect(`/me/profile?next=${encodeURIComponent("/projects/new")}&required=1`);

  const { fields, error, step } = readFields(fd);
  if (!fields?.budget_min) return { error, step };

  const supabase = await createClient();
  const { data, error: dbError } = await supabase
    .from("projects")
    .insert({ client_id: user.id, ...fields })
    .select("id")
    .single();
  if (dbError || !data) return { error: dbMessage(dbError?.message ?? "") };
  revalidatePath("/projects");
  redirect(`/projects/${data.id}?created=1`);
}

async function loadOwnProject(id: string, userId: string): Promise<ProjectRow | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("project_list").select(PROJECT_COLUMNS).eq("id", id).maybeSingle();
  const row = data as ProjectRow | null;
  return row && row.client_id === userId && !row.deleted_at ? row : null;
}

export async function updateProject(_prev: ProjectFormState, fd: FormData): Promise<ProjectFormState> {
  const id = str(fd, "id");
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/projects/${id}/edit`)}`);
  const row = await loadOwnProject(id, user.id);
  if (!row) return { error: "본인이 등록한 프로젝트만 고칠 수 있습니다." };
  if (!isEditableStatus(row.status)) return { error: "계약이 시작된 프로젝트는 고칠 수 없습니다." };

  const locked = (row.applicant_count ?? 0) > 0;
  const { fields, error, step } = readFields(fd, {
    start: toDateInput(row.recruit_start_at), end: toDateInput(row.recruit_end_at), locked,
  });
  if (!fields) return { error, step };
  // 잠긴 수정이면 fields에 예산과 날짜가 없다. 보낸 값과 상관없이 원래 값이 남는다.
  const update = fields;
  const supabase = await createClient();
  const { error: dbError } = await supabase.from("projects").update(update).eq("id", id).eq("client_id", user.id);
  if (dbError) return { error: dbMessage(dbError.message) };
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
  redirect(`/projects/${id}?updated=1`);
}

export async function deleteProject(fd: FormData): Promise<void> {
  const id = str(fd, "id");
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/projects/${id}`)}`);
  const row = await loadOwnProject(id, user.id);
  if (!row) redirect(`/projects/${id}?error=forbidden`);
  if (!isEditableStatus(row.status)) redirect(`/projects/${id}?error=locked`);
  const supabase = await createClient();
  // 소프트 삭제: 행은 남기고 deleted_at만 채운다. 지원 기록과 계약 기록이 남는다.
  const { error } = await supabase.from("projects").update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("client_id", user.id);
  if (error) redirect(`/projects/${id}?error=locked`);
  revalidatePath("/projects");
  redirect("/projects?deleted=1");
}
