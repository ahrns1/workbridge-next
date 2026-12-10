"use server";
// 지원 제출(RFP 3.2.4)과 의뢰인의 지원 처리(수락, 직접 거절, 모집 마감).
// 지원 제출은 RLS(프리랜서만, 모집 중인 남의 프로젝트에만)와 유일 제약(1인 1회)이 다시 막는다.
// 처리는 DB 함수(workflow 스키마, public 감싸기 함수)가 소유자 검사, 행 잠금, 자동 거절, 알림을 한 번에 한다.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUser, getProfile, isProfileComplete } from "@/lib/auth";
import { BUDGET_MAX_MANWON, MANWON, isUuid } from "@/lib/projects";
import { COVER_LETTER_MAX } from "@/lib/applications";
import type { FormState } from "./auth";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function int(fd: FormData, key: string, min: number, max: number): number | null {
  const raw = str(fd, key);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

export async function applyToProject(_prev: FormState, fd: FormData): Promise<FormState> {
  const projectId = str(fd, "project_id");
  if (!isUuid(projectId)) return { error: "프로젝트를 찾지 못했습니다." };
  const back = `/projects/${projectId}/apply`;
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(back)}`);
  const profile = await getProfile(user.id);
  if (!profile?.role) redirect(`/onboarding/role?next=${encodeURIComponent(back)}`);
  if (profile.role !== "freelancer") return { error: "지원은 프리랜서만 할 수 있습니다." };
  if (!isProfileComplete(profile)) redirect(`/me/profile?next=${encodeURIComponent(back)}&required=1`);

  const coverLetter = str(fd, "cover_letter");
  if (!coverLetter || coverLetter.length > COVER_LETTER_MAX) return { error: `자기소개를 1~${COVER_LETTER_MAX}자로 적어 주세요.` };
  const amount = int(fd, "proposed_amount", 1, BUDGET_MAX_MANWON);
  if (amount === null) return { error: `예상 단가는 1~${BUDGET_MAX_MANWON.toLocaleString("ko-KR")}만 원 사이 정수로 적어 주세요.` };
  const days = int(fd, "proposed_days", 1, 365);
  if (days === null) return { error: "예상 기간은 1~365일로 적어 주세요." };

  const supabase = await createClient();
  const { error } = await supabase.from("applications").insert({
    project_id: projectId,
    freelancer_id: user.id,
    cover_letter: coverLetter,
    proposed_amount: amount * MANWON,
    proposed_days: days,
  });
  if (error) {
    if (error.code === "23505") return { error: "이미 지원한 프로젝트입니다. 내 지원 현황에서 확인해 주세요." };
    if (error.code === "42501") return { error: "모집 중인 프로젝트에만 지원할 수 있습니다." };
    return { error: "지원서를 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요." };
  }
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/me/applications");
  redirect("/me/applications?applied=1");
}

// DB 함수가 막은 이유를 사용자 말로 바꾼다. 원문은 화면에 내보내지 않는다.
function decideMessage(message: string): string {
  if (message.includes("already decided")) return "already";
  if (message.includes("not recruiting")) return "closed";
  if (message.includes("not found")) return "forbidden";
  return "failed";
}

export async function decideApplication(fd: FormData): Promise<void> {
  const projectId = str(fd, "project_id");
  const applicationId = str(fd, "application_id");
  const decision = str(fd, "decision");
  if (!isUuid(projectId) || !isUuid(applicationId) || (decision !== "accept" && decision !== "reject")) {
    redirect("/me/projects?error=forbidden");
  }
  const back = `/me/projects/${projectId}`;
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(back)}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decide_application", {
    p_application_id: applicationId,
    p_accept: decision === "accept",
  });
  if (error) redirect(`${back}?error=${decideMessage(error.message)}`);
  revalidatePath(back);
  revalidatePath(`/projects/${projectId}`);
  redirect(`${back}?done=${data === "accepted" ? "accepted" : "rejected"}`);
}

export async function closeRecruitment(fd: FormData): Promise<void> {
  const projectId = str(fd, "project_id");
  if (!isUuid(projectId)) redirect("/me/projects?error=forbidden");
  const back = `/me/projects/${projectId}`;
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(back)}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_project", { p_project_id: projectId });
  if (error) redirect(`${back}?error=${decideMessage(error.message)}`);
  revalidatePath(back);
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/projects");
  redirect(`${back}?done=closed`);
}
