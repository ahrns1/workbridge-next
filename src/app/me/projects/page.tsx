// 내 프로젝트(의뢰인): 등록한 프로젝트와 지원자 수, 모집 단계, 거래 단계. 누르면 지원자 관리로 간다.
import { Suspense } from "react";
import Link from "next/link";
import { requireCompleteProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DEAL_LABEL, PROJECT_COLUMNS, formatBudget, formatDate, type ProjectRow } from "@/lib/projects";
import { PhaseBadge } from "@/components/project-card";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "내 프로젝트 | 워크브릿지" };

const ERROR: Record<string, string> = { forbidden: "본인이 등록한 프로젝트만 관리할 수 있습니다." };

async function MyProjectList({ searchParams }: { searchParams: PageProps<"/me/projects">["searchParams"] }) {
  const [{ user, profile }, sp] = await Promise.all([requireCompleteProfile("/me/projects"), searchParams]);
  if (profile.role !== "client") {
    return (
      <div className="flex flex-col gap-3">
        <p role="status" className="rounded-lg border border-border p-4 text-sm">내 프로젝트는 의뢰인 메뉴입니다. 프리랜서는 내 지원 현황에서 지원 결과를 봅니다.</p>
        <Link className={buttonVariants({ variant: "outline" })} href="/me/applications">내 지원 현황</Link>
      </div>
    );
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("project_list").select(PROJECT_COLUMNS)
    .eq("client_id", user.id).is("deleted_at", null).order("created_at", { ascending: false });
  const rows = (data as ProjectRow[] | null) ?? [];
  const err = typeof sp.error === "string" ? ERROR[sp.error] ?? ERROR.forbidden : null;
  return (
    <>
      {err && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{err}</p>}
      {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">프로젝트를 불러오지 못했습니다.</p>}
      <div className="flex items-center justify-between gap-3">
        <p aria-live="polite" className="text-sm text-muted-foreground">프로젝트 {rows.length}개</p>
        <Link className={buttonVariants({ size: "sm" })} href="/projects/new">프로젝트 등록</Link>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm">아직 등록한 프로젝트가 없습니다.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((p) => (
            <li key={p.id} className="rounded-xl border border-border p-4 transition-colors hover:border-primary/50">
              <Link href={`/me/projects/${p.id}`} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <PhaseBadge phase={p.phase} />
                  {DEAL_LABEL[p.status] && <span className="rounded-md border border-border px-2 py-0.5">거래 단계: {DEAL_LABEL[p.status]}</span>}
                  <span>지원자 {p.applicant_count ?? 0}명</span>
                </div>
                <h2 className="font-semibold">{p.title}</h2>
                <p className="text-sm text-muted-foreground">예산 {formatBudget(p.budget_min, p.budget_max)} · 마감 {formatDate(p.recruit_end_at)}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function MyProjectsPage(props: PageProps<"/me/projects">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold">내 프로젝트</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <MyProjectList searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
