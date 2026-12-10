// 지원서 작성(RFP 3.2.4). 들어오기 전에 로그인, 역할, 필수 프로필을 확인하고, 끝나면 이 화면으로 돌아온다(RFP 3.1.3).
// 이미 지원했으면 내 지원 현황으로 보낸다. 모집 중이 아니면 폼을 보이지 않는다.
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireCompleteProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PROJECT_COLUMNS, formatBudget, formatDate, isUuid, type ProjectRow } from "@/lib/projects";
import { buttonVariants } from "@/components/ui/button";
import { ApplyForm } from "./apply-form";

export const metadata = { title: "지원하기 | 워크브릿지" };

function Notice({ children, href, label }: { children: React.ReactNode; href: string; label: string }) {
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="rounded-lg border border-border p-4 text-sm">{children}</p>
      <Link className={buttonVariants({ variant: "outline" })} href={href}>{label}</Link>
    </div>
  );
}

async function ApplyBody({ params }: { params: PageProps<"/projects/[id]/apply">["params"] }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user, profile } = await requireCompleteProfile(`/projects/${id}/apply`);
  if (profile.role !== "freelancer") {
    return <Notice href={`/projects/${id}`} label="프로젝트로 돌아가기">지원은 프리랜서만 할 수 있습니다.</Notice>;
  }
  const supabase = await createClient();
  const [{ data }, { data: mine }] = await Promise.all([
    supabase.from("project_list").select(PROJECT_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("applications").select("id").eq("project_id", id).eq("freelancer_id", user.id).maybeSingle(),
  ]);
  const p = data as ProjectRow | null;
  if (!p || p.deleted_at) notFound();
  if (mine) redirect(`/me/applications?already=1#application-${mine.id}`);
  if (p.phase !== "open") {
    const why = p.phase === "upcoming" ? `모집 시작일(${formatDate(p.recruit_start_at)}) 전입니다.` : "모집이 마감된 프로젝트입니다.";
    return <Notice href={`/projects/${id}`} label="프로젝트로 돌아가기">{why} 지금은 지원할 수 없습니다.</Notice>;
  }
  return (
    <>
      <section aria-labelledby="target" className="flex flex-col gap-1 rounded-xl border border-border p-4 text-sm">
        <h2 id="target" className="font-semibold">{p.title}</h2>
        <p className="text-muted-foreground">
          예산 {formatBudget(p.budget_min, p.budget_max)} · 예상 기간 {p.duration_days}일 · 마감 {formatDate(p.recruit_end_at)}
        </p>
      </section>
      <ApplyForm projectId={p.id} />
    </>
  );
}

export default function ApplyPage(props: PageProps<"/projects/[id]/apply">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-12">
      <h1 className="text-2xl font-bold">지원하기</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <ApplyBody params={props.params} />
      </Suspense>
    </main>
  );
}
