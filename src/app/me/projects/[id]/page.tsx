// 지원자 관리(의뢰인, RFP 3.2.4): 지원자 목록과 지원서, 수락과 거절, 모집 마감.
// 지원서는 RLS로 그 프로젝트의 의뢰인과 지원자 본인만 읽힌다. 처리는 DB 함수가 소유자를 다시 확인한다.
import { safeImageUrl } from "@/lib/image";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { APPLICATION_STATUS_LABEL, type ApplicationStatus } from "@/lib/applications";
import { DEAL_LABEL, PROJECT_COLUMNS, formatBudget, formatDate, formatManwon, isUuid, type ProjectRow } from "@/lib/projects";
import { PhaseBadge } from "@/components/project-card";
import { buttonVariants } from "@/components/ui/button";
import { CloseRecruitmentButton, DecideButtons } from "./decide-buttons";

export const metadata = { title: "지원자 관리 | 워크브릿지" };

type AppRow = {
  id: string;
  status: ApplicationStatus;
  cover_letter: string;
  proposed_amount: number;
  proposed_days: number;
  created_at: string;
  freelancer: { id: string; name: string; skills: string[]; career_years: number | null; hourly_rate: number | null; portfolio_url: string | null; portfolio_images: string[] } | null;
};

const DONE: Record<string, string> = {
  accepted: "지원을 수락했습니다. 나머지 대기 지원은 자동으로 거절했습니다. 계약 단계로 넘어갑니다.",
  rejected: "지원을 거절했습니다.",
  closed: "모집을 마감했습니다. 대기 중이던 지원은 모두 거절했습니다.",
};
const ERROR: Record<string, string> = {
  already: "이미 처리된 지원입니다.",
  closed: "모집 중인 프로젝트에서만 처리할 수 있습니다. 마감일이 지나면 대기 지원은 자동으로 거절됩니다.",
  forbidden: "본인이 등록한 프로젝트의 지원만 처리할 수 있습니다.",
  failed: "처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
};

async function Manage({ params, searchParams }: {
  params: PageProps<"/me/projects/[id]">["params"];
  searchParams: PageProps<"/me/projects/[id]">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const user = await requireUser(`/me/projects/${id}`);
  const supabase = await createClient();
  const { data } = await supabase.from("project_list").select(PROJECT_COLUMNS).eq("id", id).maybeSingle();
  const p = data as ProjectRow | null;
  if (!p || p.deleted_at) notFound();
  if (p.client_id !== user.id) redirect("/me/projects?error=forbidden");

  const { data: appData, error } = await supabase.from("applications")
    .select("id, status, cover_letter, proposed_amount, proposed_days, created_at, freelancer:profiles(id, name, skills, career_years, hourly_rate, portfolio_url, portfolio_images)")
    .eq("project_id", id).order("created_at", { ascending: true });
  const apps = (appData as AppRow[] | null) ?? [];
  // 진행 중인 계약(금액 거부와 취소 제외)이 있으면 계약 화면으로 가는 버튼을 보인다.
  const { data: contractRow } = await supabase.from("contracts").select("id").eq("project_id", id)
    .not("status", "in", "(amount_declined,cancelled)").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const pendingCount = apps.filter((a) => a.status === "pending").length;
  const canDecide = p.phase === "open";
  const done = typeof sp.done === "string" ? DONE[sp.done] : undefined;
  const err = typeof sp.error === "string" ? ERROR[sp.error] ?? ERROR.failed : undefined;

  return (
    <>
      {done && <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">{done}</p>}
      {err && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{err}</p>}
      <section aria-labelledby="proj" className="flex flex-col gap-2 rounded-xl border border-border p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <PhaseBadge phase={p.phase} />
          {DEAL_LABEL[p.status] && <span className="rounded-md border border-border px-2 py-0.5">거래 단계: {DEAL_LABEL[p.status]}</span>}
        </div>
        <h2 id="proj" className="text-lg font-semibold"><Link href={`/projects/${p.id}`} className="hover:underline">{p.title}</Link></h2>
        <p className="text-sm text-muted-foreground">예산 {formatBudget(p.budget_min, p.budget_max)} · 모집 {formatDate(p.recruit_start_at)} ~ {formatDate(p.recruit_end_at)}</p>
        {p.status === "recruiting" && (
          <div className="pt-1"><CloseRecruitmentButton projectId={p.id} pending={pendingCount} /></div>
        )}
        {contractRow && (
          <Link href={`/contracts/${contractRow.id}`} className={buttonVariants({ size: "sm" }) + " self-start"}>계약 진행하기</Link>
        )}
      </section>

      <section aria-labelledby="apps" className="flex flex-col gap-3">
        <h2 id="apps" className="text-lg font-semibold">지원자</h2>
        <p aria-live="polite" className="text-sm text-muted-foreground">지원 {apps.length}건 · 대기 {pendingCount}건</p>
        {p.status === "recruiting" && (
          <p className="text-sm text-muted-foreground">수락과 거절은 모집 마감일({formatDate(p.recruit_end_at)}) 전까지 할 수 있습니다. 마감일이 지나면 대기 중인 지원은 자동으로 거절됩니다.</p>
        )}
        {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">지원자를 불러오지 못했습니다.</p>}
        {!canDecide && pendingCount > 0 && (
          <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground">모집 기간이 아니라 지금은 수락하거나 거절할 수 없습니다.</p>
        )}
        {apps.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-sm">아직 지원자가 없습니다.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {apps.map((a) => {
              const name = a.freelancer?.name || "이름 없음";
              return (
                <li key={a.id} className="flex flex-col gap-3 rounded-xl border border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {a.freelancer ? <Link href={`/users/${a.freelancer.id}`} className="font-semibold hover:underline">{name}</Link> : <span className="font-semibold">{name}</span>}
                    <span className="rounded-md border border-border px-2 py-0.5 text-xs" data-testid="application-status">{APPLICATION_STATUS_LABEL[a.status]}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    예상 단가 {formatManwon(a.proposed_amount)} · 예상 기간 {a.proposed_days}일 · 지원일 {formatDate(a.created_at)}
                    {a.freelancer?.career_years != null && ` · 경력 ${a.freelancer.career_years}년`}
                  </p>
                  {!!a.freelancer?.skills.length && (
                    <ul className="flex flex-wrap gap-1" aria-label="보유 기술">
                      {a.freelancer.skills.map((s) => <li key={s} className="rounded-md bg-muted px-2 py-0.5 text-xs">{s}</li>)}
                    </ul>
                  )}
                  <details className="text-sm" open={a.status === "pending"}>
                    <summary className="cursor-pointer text-muted-foreground">자기소개</summary>
                    <p className="mt-2 whitespace-pre-wrap leading-relaxed">{a.cover_letter}</p>
                  </details>
                  {a.freelancer?.portfolio_url && (
                    <a href={a.freelancer.portfolio_url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">포트폴리오 열기</a>
                  )}
                  {!!a.freelancer?.portfolio_images.length && (
                    <ul className="flex gap-2" aria-label="포트폴리오 이미지">
                      {a.freelancer.portfolio_images.slice(0, 3).map((src, i) => safeImageUrl(src) && (
                        <li key={src}>
                          <a href={safeImageUrl(src)!} target="_blank" rel="noopener noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={safeImageUrl(src)!} alt={`${name} 포트폴리오 이미지 ${i + 1}`} className="size-16 rounded-md border border-border object-cover" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                  {a.status === "pending" && canDecide && <DecideButtons projectId={p.id} applicationId={a.id} name={name} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

export default function ManageApplicantsPage(props: PageProps<"/me/projects/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <Link href="/me/projects" className="text-sm text-muted-foreground hover:text-foreground">← 내 프로젝트</Link>
      <h1 className="text-2xl font-bold">지원자 관리</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <Manage params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
