// 내 지원 현황(RFP 3.2.4): 프리랜서가 보낸 지원서와 결과. 처리된 뒤에도 결과가 남는다.
// 지원서는 RLS로 본인 것만 읽힌다.
import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { APPLICATION_STATUS_LABEL, type ApplicationStatus } from "@/lib/applications";
import { formatDate, formatManwon } from "@/lib/projects";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "내 지원 현황 | 워크브릿지" };

type Row = {
  id: string;
  status: ApplicationStatus;
  cover_letter: string;
  proposed_amount: number;
  proposed_days: number;
  created_at: string;
  decided_at: string | null;
  project_id: string;
  project: { title: string; deleted_at: string | null } | null;
  contract: { id: string } | { id: string }[] | null;
};

// 수락된 지원의 계약 id. 금액 거부 뒤 새 계약은 다른 지원에 생기므로 지원마다 계약은 하나다.
function contractOf(a: Row): string | null {
  const c = Array.isArray(a.contract) ? a.contract[0] : a.contract;
  return c?.id ?? null;
}

const TONE: Record<ApplicationStatus, string> = {
  pending: "border-border",
  accepted: "border-primary bg-primary/10 text-primary",
  rejected: "border-destructive/40 text-destructive",
  auto_rejected: "border-border text-muted-foreground",
  deadline_rejected: "border-border text-muted-foreground",
};

async function ApplicationList({ searchParams }: { searchParams: PageProps<"/me/applications">["searchParams"] }) {
  const [user, sp] = await Promise.all([requireUser("/me/applications"), searchParams]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("applications")
    .select("id, status, cover_letter, proposed_amount, proposed_days, created_at, decided_at, project_id, project:projects(title, deleted_at), contract:contracts(id)")
    .eq("freelancer_id", user.id)
    .order("created_at", { ascending: false });
  const rows = (data as Row[] | null) ?? [];
  const notice = typeof sp.applied === "string" ? "지원서를 제출했습니다. 의뢰인이 확인하면 알림으로 알려 드립니다."
    : typeof sp.already === "string" ? "이미 지원한 프로젝트입니다." : null;

  return (
    <>
      {notice && <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">{notice}</p>}
      {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">지원 현황을 불러오지 못했습니다.</p>}
      <p aria-live="polite" className="text-sm text-muted-foreground">지원 {rows.length}건</p>
      {rows.length === 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border p-6 text-sm">
          <p>아직 지원한 프로젝트가 없습니다.</p>
          <Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/projects?phase=open">모집 중인 프로젝트 보기</Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((a) => (
            <li key={a.id} id={`application-${a.id}`} className="flex flex-col gap-2 rounded-xl border border-border p-4 target:border-primary">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {a.project && !a.project.deleted_at
                  ? <Link href={`/projects/${a.project_id}`} className="font-semibold hover:underline">{a.project.title}</Link>
                  : <span className="font-semibold text-muted-foreground">삭제된 프로젝트</span>}
                <span className={`rounded-md border px-2 py-0.5 text-xs ${TONE[a.status]}`} data-testid="application-status">
                  {APPLICATION_STATUS_LABEL[a.status]}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                예상 단가 {formatManwon(a.proposed_amount)} · 예상 기간 {a.proposed_days}일 · 지원일 {formatDate(a.created_at)}
                {a.decided_at && ` · 처리일 ${formatDate(a.decided_at)}`}
              </p>
              {a.status === "accepted" && contractOf(a) && (
                <Link href={`/contracts/${contractOf(a)}`} className={buttonVariants({ size: "sm" }) + " self-start"}>계약 진행하기</Link>
              )}
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">자기소개 보기</summary>
                <p className="mt-2 whitespace-pre-wrap leading-relaxed">{a.cover_letter}</p>
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function MyApplicationsPage(props: PageProps<"/me/applications">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold">내 지원 현황</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <ApplicationList searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
