// AI 단가 분석 결과(RFP 3.5.2, 화면 6): 기능명과 설명, 기능별 단가와 근거, 총액, 예산 반영.
// 등록한 의뢰인만 본다. 결과는 RLS로 본인 것만 읽힌다.
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PROJECT_COLUMNS, formatBudget, isEditableStatus, isUuid, type ProjectRow } from "@/lib/projects";
import { formatDateTime, formatWon } from "@/lib/contracts";
import { budgetRange, type EstimateItem } from "@/lib/estimate";
import { applyEstimateBudget } from "@/app/actions/estimate";
import { ConfirmButton } from "@/app/contracts/[id]/contract-forms";
import { EstimateForm } from "./estimate-form";

export const metadata = { title: "AI 단가 분석 | 워크브릿지" };
// 분석 버튼의 서버 액션도 이 화면의 서버 함수에서 돈다. 상한을 정해 요청이 오래 붙잡히지 않게 한다.
export const maxDuration = 180;

type Estimate = { id: string; model: string; summary: string; items: EstimateItem[]; total_amount: number; created_at: string };

async function EstimateView({ params, searchParams }: {
  params: PageProps<"/projects/[id]/estimate">["params"];
  searchParams: PageProps<"/projects/[id]/estimate">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const user = await requireUser(`/projects/${id}/estimate`);
  const supabase = await createClient();
  const { data } = await supabase.from("project_list").select(PROJECT_COLUMNS).eq("id", id).maybeSingle();
  const p = data as ProjectRow | null;
  if (!p || p.deleted_at) notFound();
  if (p.client_id !== user.id) redirect(`/projects/${id}`);

  const wanted = typeof sp.id === "string" && isUuid(sp.id) ? sp.id : null;
  let query = supabase.from("ai_estimates").select("id, model, summary, items, total_amount, created_at").eq("project_id", id);
  query = wanted ? query.eq("id", wanted) : query.order("created_at", { ascending: false }).limit(1);
  const { data: estData } = await query.maybeSingle();
  const est = estData as Estimate | null;
  const canApply = isEditableStatus(p.status) && (p.applicant_count ?? 0) === 0;
  const range = est ? budgetRange(est.total_amount) : null;

  return (
    <>
      {sp.error === "locked" && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">지원자가 있거나 계약이 시작되어 예산을 바꿀 수 없습니다.</p>}
      <section className="flex flex-col gap-2 rounded-xl border border-border p-4 text-sm">
        <Link href={`/projects/${p.id}`} className="font-semibold hover:underline">{p.title}</Link>
        <p className="text-muted-foreground">현재 예산 {formatBudget(p.budget_min, p.budget_max)} · 예상 기간 {p.duration_days}일</p>
        <p className="text-muted-foreground">프로젝트 설명을 AI가 단위 기능으로 나누고 기능별 단가와 근거를 붙입니다. 결과는 참고용이며 실제 금액은 프리랜서와 합의해 정합니다.</p>
        <EstimateForm projectId={p.id} again={!!est} />
      </section>

      {est ? (
        <section className="flex flex-col gap-4" aria-labelledby="report">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="report" className="text-lg font-semibold">분석 리포트</h2>
            <span className="text-xs text-muted-foreground">{formatDateTime(est.created_at)} · {est.model}</span>
          </div>
          <p className="text-sm leading-relaxed">{est.summary}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">기능</th>
                  <th className="py-2 pr-3 font-medium">설명</th>
                  <th className="py-2 pr-3 text-right font-medium">단가</th>
                  <th className="py-2 font-medium">근거</th>
                </tr>
              </thead>
              <tbody>
                {est.items.map((it, i) => (
                  <tr key={i} className="border-b border-border align-top">
                    <td className="py-2 pr-3 font-medium">{it.name}</td>
                    <td className="py-2 pr-3">{it.description}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right">{formatWon(it.amount)}</td>
                    <td className="py-2 text-muted-foreground">{it.reason}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2} className="py-2 pr-3 font-semibold">총액</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right font-semibold" data-testid="estimate-total">{formatWon(est.total_amount)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          {range && (
            <div className="flex flex-col gap-2 rounded-xl border border-border p-4 text-sm">
              <p>예산 반영: 총액의 90%~110%인 <strong>{range.min.toLocaleString("ko-KR")}만 원 ~ {range.max.toLocaleString("ko-KR")}만 원</strong>으로 프로젝트 예산을 바꿉니다.</p>
              {canApply ? (
                <ConfirmButton action={applyEstimateBudget} fields={{ project_id: p.id, estimate_id: est.id }} label="이 범위로 예산 반영"
                  confirm={`프로젝트 예산을 ${range.min}만 원 ~ ${range.max}만 원으로 바꿀까요?`} />
              ) : (
                <p className="text-muted-foreground">지원자가 생겼거나 계약이 시작되어 예산을 바꿀 수 없습니다.</p>
              )}
            </div>
          )}
        </section>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm">아직 분석한 결과가 없습니다.</p>
      )}
    </>
  );
}

export default function EstimatePage(props: PageProps<"/projects/[id]/estimate">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold">AI 단가 분석</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <EstimateView params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
