// 프로젝트 수정(RFP 3.2.1). 본인만, 계약 전에만. 지원자가 있으면 예산과 일정은 잠근다.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MANWON, PROJECT_COLUMNS, isEditableStatus, toDateInput, todayKst, type ProjectRow } from "@/lib/projects";
import { buttonVariants } from "@/components/ui/button";
import { ProjectForm } from "../../project-form";

export const metadata = { title: "프로젝트 수정 | 워크브릿지" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function EditBody({ params }: { params: PageProps<"/projects/[id]/edit">["params"] }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const user = await requireUser(`/projects/${id}/edit`);
  const supabase = await createClient();
  const { data } = await supabase.from("project_list").select(PROJECT_COLUMNS).eq("id", id).maybeSingle();
  const row = data as ProjectRow | null;
  if (!row || row.deleted_at) notFound();
  if (row.client_id !== user.id || !isEditableStatus(row.status)) {
    return (
      <div className="flex flex-col gap-3">
        <p role="status" className="rounded-lg border border-border p-4 text-sm">
          {row.client_id !== user.id ? "본인이 등록한 프로젝트만 고칠 수 있습니다." : "계약이 시작된 프로젝트는 고칠 수 없습니다."}
        </p>
        <Link className={buttonVariants({ variant: "outline" })} href={`/projects/${id}`}>프로젝트로 돌아가기</Link>
      </div>
    );
  }
  return (
    <ProjectForm mode="edit" today={todayKst()} scheduleLocked={(row.applicant_count ?? 0) > 0} initial={{
      id: row.id, title: row.title, description: row.description, category: row.category, skills: row.skills,
      budget_min: String(row.budget_min / MANWON), budget_max: String(row.budget_max / MANWON),
      duration_days: String(row.duration_days),
      recruit_start: toDateInput(row.recruit_start_at), recruit_end: toDateInput(row.recruit_end_at),
    }} />
  );
}

export default function EditProjectPage(props: PageProps<"/projects/[id]/edit">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-12">
      <h1 className="text-2xl font-bold">프로젝트 수정</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <EditBody params={props.params} />
      </Suspense>
    </main>
  );
}
