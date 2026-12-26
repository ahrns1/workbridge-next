// 계약 상세(RFP 3.6, 3.7): 자동 생성 계약서, 합의 금액 조율, 양측 서명, 결제(예치), 납품, 완료 승인, 정산, 리뷰.
// 계약은 RLS로 양 당사자만 읽힌다. 동작은 서버 액션과 DB 함수가 당사자와 상태를 다시 검사한다.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MANWON, formatDate, isUuid } from "@/lib/projects";
import {
  CONTRACT_STATUS_LABEL, ESCROW_STATUS_LABEL, FEE_RATE, PAYMENT_STATUS_LABEL, REVIEW_TAGS,
  formatDateTime, formatWon, type ContractStatus, type EscrowStatus, type PaymentStatus,
} from "@/lib/contracts";
import {
  approveCompletion, cancelContract, requestDelivery, respondAmount, signContract,
} from "@/app/actions/contract";
import { ConfirmButton, ProposeForm, ReviewForm } from "./contract-forms";
import { PayButton } from "./pay-button";

export const metadata = { title: "계약 | 워크브릿지" };

type ContractRow = {
  id: string;
  project_id: string;
  client_id: string;
  freelancer_id: string;
  agreed_amount: number | null;
  duration_days: number | null;
  status: ContractStatus;
  client_signed_at: string | null;
  freelancer_signed_at: string | null;
  delivery_requested_at: string | null;
  completed_at: string | null;
  created_at: string;
  project: { title: string; description: string; category: string } | null;
  application: { proposed_amount: number; proposed_days: number } | null;
  client: { name: string; company_name: string | null } | null;
  freelancer: { name: string } | null;
};

type PaymentRow = {
  order_id: string;
  amount: number;
  status: PaymentStatus;
  escrow_status: EscrowStatus;
  fee_amount: number | null;
  payout_amount: number | null;
  approved_at: string | null;
  released_at: string | null;
};

type ReviewRow = { reviewer_id: string; rating: number; content: string; tags: string[]; created_at: string };

const DONE: Record<string, string> = {
  proposed: "합의 금액을 제시했습니다. 프리랜서에게 알림이 갔습니다.",
  agreed: "금액에 동의했습니다. 계약서가 만들어졌습니다. 양측이 서명하면 결제 단계로 넘어갑니다.",
  declined: "금액을 거부했습니다. 이 지원은 거절 처리되고 프로젝트는 다시 모집 중이 됩니다.",
  signed: "서명했습니다.",
  cancelled: "계약을 취소했습니다. 프로젝트도 취소되었습니다.",
  paid: "결제가 완료되었습니다. 대금은 완료 승인 때까지 워크브릿지가 맡아 둡니다.",
  delivered: "납품을 요청했습니다. 의뢰인이 확인하고 완료 승인을 하면 정산됩니다.",
  completed: "완료 승인했습니다. 수수료 10%를 뺀 금액이 프리랜서에게 정산됩니다.",
  reviewed: "리뷰를 남겼습니다.",
};
const ERROR: Record<string, string> = {
  forbidden: "이 계약의 당사자만 볼 수 있습니다.",
  role: "이 단계는 상대방이 처리할 차례입니다.",
  signed: "이미 서명했습니다.",
  range: "금액이나 기간이 범위를 벗어났습니다.",
  state: "계약 상태가 바뀌어 처리하지 못했습니다. 화면을 새로 고쳐 확인해 주세요.",
  amount: "결제 금액이 주문 금액과 달라 승인하지 않았습니다.",
  rejected: "결제가 승인되지 않았습니다. 다시 시도해 주세요.",
  canceled: "결제를 취소했습니다. 다시 결제할 수 있습니다.",
  payment: "결제 승인을 끝내지 못했습니다. 잠시 뒤 결제 내역에서 확인해 주세요.",
  refunded: "계약 상태가 바뀌어 결제를 반영하지 못했습니다. 승인된 결제는 취소했습니다.",
};

// 진행 단계 표시(취소와 거부는 따로 안내한다).
const STEPS: { key: ContractStatus[]; label: string }[] = [
  { key: ["amount_proposed"], label: "금액 합의" },
  { key: ["awaiting_signature"], label: "서명" },
  { key: ["awaiting_payment"], label: "결제" },
  { key: ["in_progress"], label: "작업" },
  { key: ["delivery_requested"], label: "납품 확인" },
  { key: ["completed"], label: "완료" },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 panel">
      <h2 className="t-h3">{title}</h2>
      {children}
    </section>
  );
}

async function Contract({ params, searchParams }: {
  params: PageProps<"/contracts/[id]">["params"];
  searchParams: PageProps<"/contracts/[id]">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const user = await requireUser(`/contracts/${id}`);
  const supabase = await createClient();
  const { data } = await supabase.from("contracts")
    .select("id, project_id, client_id, freelancer_id, agreed_amount, duration_days, status, client_signed_at, freelancer_signed_at, delivery_requested_at, completed_at, created_at, project:projects(title, description, category), application:applications(proposed_amount, proposed_days), client:profiles!contracts_client_id_fkey(name, company_name), freelancer:profiles!contracts_freelancer_id_fkey(name)")
    .eq("id", id).maybeSingle();
  const c = data as ContractRow | null;
  if (!c) notFound();
  const [{ data: payData }, { data: reviewData }] = await Promise.all([
    supabase.from("payments").select("order_id, amount, status, escrow_status, fee_amount, payout_amount, approved_at, released_at")
      .eq("contract_id", id).order("created_at", { ascending: false }),
    supabase.from("reviews").select("reviewer_id, rating, content, tags, created_at").eq("contract_id", id),
  ]);
  const payments = (payData as PaymentRow[] | null) ?? [];
  const paid = payments.find((p) => p.status === "done");
  const reviews = (reviewData as ReviewRow[] | null) ?? [];

  const isClient = user.id === c.client_id;
  const me = isClient ? "client" : "freelancer";
  const clientName = c.client?.name || "의뢰인";
  const freelancerName = c.freelancer?.name || "프리랜서";
  const otherName = isClient ? freelancerName : clientName;
  const otherId = isClient ? c.freelancer_id : c.client_id;
  const title = c.project?.title ?? "프로젝트";
  const mySigned = isClient ? c.client_signed_at : c.freelancer_signed_at;
  const myReview = reviews.find((r) => r.reviewer_id === user.id);
  const stepIndex = STEPS.findIndex((s) => s.key.includes(c.status));
  // 단계가 끝난 날짜. 금액 합의와 작업은 저장된 날짜가 따로 없어 비우거나 납품 요청일을 쓴다.
  const signedAt = c.client_signed_at && c.freelancer_signed_at ? (c.client_signed_at > c.freelancer_signed_at ? c.client_signed_at : c.freelancer_signed_at) : null;
  const stepDates = [null, signedAt, paid?.approved_at, c.delivery_requested_at, c.completed_at, c.completed_at];
  const f = { contract_id: c.id };
  const done = typeof sp.done === "string" ? DONE[sp.done] : undefined;
  const err = typeof sp.error === "string" ? ERROR[sp.error] ?? ERROR.state : undefined;
  const amountText = c.agreed_amount ? formatWon(c.agreed_amount) : "제시 전";
  const fee = c.agreed_amount ? Math.round(c.agreed_amount * FEE_RATE) : 0;

  return (
    <>
      {done && <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">{done}</p>}
      {err && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{err}</p>}

      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          <Link href={`/projects/${c.project_id}`} className="hover:underline">{title}</Link>
        </p>
        <p className="text-sm">
          상태: <strong data-testid="contract-status">{CONTRACT_STATUS_LABEL[c.status]}</strong> · 상대방:{" "}
          <Link href={`/users/${otherId}`} className="text-primary hover:underline">{otherName}</Link>
        </p>
      </div>

      {/* 지금 내가 할 일 */}
      <Section title="지금 할 일">
        {c.status === "amount_proposed" && isClient && (
          <>
            <p className="text-sm text-muted-foreground">
              {c.agreed_amount
                ? `${amountText}(${c.duration_days}일)을 제시했습니다. ${freelancerName} 님의 답을 기다립니다. 답하기 전에는 다시 제시할 수 있습니다.`
                : `${freelancerName} 님이 지원서에 적은 금액은 ${formatWon(c.application?.proposed_amount ?? 0)}, 기간은 ${c.application?.proposed_days ?? "-"}일입니다. 합의 금액을 제시해 주세요.`}
            </p>
            <ProposeForm contractId={c.id} again={!!c.agreed_amount}
              amountManwon={Math.round((c.agreed_amount ?? c.application?.proposed_amount ?? MANWON) / MANWON)}
              days={c.duration_days ?? c.application?.proposed_days ?? 30} />
          </>
        )}
        {c.status === "amount_proposed" && !isClient && (
          c.agreed_amount ? (
            <>
              <p className="text-sm">{clientName} 님이 합의 금액 <strong>{amountText}</strong>, 작업 기간 <strong>{c.duration_days}일</strong>을 제시했습니다.</p>
              <div className="flex flex-wrap gap-2">
                <ConfirmButton action={respondAmount} fields={{ ...f, decision: "agree" }} label="동의하고 계약서 만들기"
                  confirm={`${amountText}, ${c.duration_days}일에 동의할까요? 계약서가 만들어지고 서명 단계로 넘어갑니다.`} />
                <ConfirmButton action={respondAmount} fields={{ ...f, decision: "decline" }} label="거부" variant="outline"
                  confirm="금액을 거부할까요? 이 지원은 거절 처리되고 되돌릴 수 없습니다." />
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground">{clientName} 님이 합의 금액을 제시하면 알림이 갑니다.</p>
        )}
        {c.status === "awaiting_signature" && (
          mySigned
            ? <p className="text-sm text-muted-foreground">서명했습니다. {otherName} 님의 서명을 기다립니다.</p>
            : (
              <div className="flex flex-col gap-2">
                <p className="text-sm">아래 계약서 내용을 확인하고 서명해 주세요. 양측이 서명하면 계약이 체결됩니다.</p>
                <ConfirmButton action={signContract} fields={f} label="계약서에 서명"
                  confirm="계약서 내용에 동의하고 서명할까요? 서명은 되돌릴 수 없습니다." />
              </div>
            )
        )}
        {c.status === "awaiting_payment" && (
          isClient
            ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm">계약이 체결되었습니다. 합의 금액 {amountText}을 결제하면 워크브릿지가 완료 승인 때까지 맡아 둡니다.</p>
                <PayButton contractId={c.id} label={`${amountText} 결제하기`} />
              </div>
            )
            : <p className="text-sm text-muted-foreground">{clientName} 님의 결제를 기다립니다. 결제가 끝나면 작업을 시작합니다.</p>
        )}
        {c.status === "in_progress" && (
          isClient
            ? <p className="text-sm text-muted-foreground">{freelancerName} 님이 작업 중입니다. 납품 요청이 오면 알림이 갑니다.</p>
            : (
              <div className="flex flex-col gap-2">
                <p className="text-sm">작업을 마치면 납품을 요청해 주세요. 결과물 전달은 의뢰인과 정한 방법으로 합니다.</p>
                <ConfirmButton action={requestDelivery} fields={f} label="납품 요청"
                  confirm="작업을 마치고 납품을 요청할까요? 의뢰인에게 알림이 갑니다." />
              </div>
            )
        )}
        {c.status === "delivery_requested" && (
          isClient
            ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm">{freelancerName} 님이 납품을 요청했습니다. 결과물을 확인하고 완료 승인을 해 주세요.</p>
                <ConfirmButton action={approveCompletion} fields={f} label="완료 승인"
                  confirm={`완료 승인할까요? 맡겨 둔 ${amountText}에서 수수료 ${formatWon(fee)}를 뺀 ${formatWon((c.agreed_amount ?? 0) - fee)}이 정산됩니다. 되돌릴 수 없습니다.`} />
              </div>
            )
            : <p className="text-sm text-muted-foreground">{clientName} 님의 완료 승인을 기다립니다.</p>
        )}
        {c.status === "completed" && (
          myReview
            ? <p className="text-sm text-muted-foreground">거래가 끝났습니다. 리뷰를 남겼습니다.</p>
            : <ReviewForm contractId={c.id} tags={REVIEW_TAGS[me]} targetName={otherName} />
        )}
        {c.status === "amount_declined" && <p className="text-sm text-muted-foreground">프리랜서가 금액을 거부해 이 계약은 끝났습니다. 프로젝트는 다시 모집 중입니다.</p>}
        {c.status === "cancelled" && <p className="text-sm text-muted-foreground">서명 전에 의뢰인이 취소한 계약입니다.</p>}
        {isClient && (c.status === "amount_proposed" || c.status === "awaiting_signature") && (
          <div className="border-t border-border pt-3">
            <ConfirmButton action={cancelContract} fields={f} label="계약 취소" variant="destructive"
              confirm="계약을 취소할까요? 프로젝트도 취소되고 되돌릴 수 없습니다. 취소는 양측 서명 전에만 할 수 있습니다." />
          </div>
        )}
      </Section>

      {/* 진행 단계: 하이파이 원본의 세로 단계. 끝난 단계에는 날짜를 보인다. */}
      {stepIndex >= 0 && (
        <Section title="진행 단계">
          <ol aria-label="진행 단계">
            {STEPS.map((s, i) => {
              const state = i < stepIndex || c.status === "completed" ? "done" : i === stepIndex ? "now" : "later";
              return (
                <li key={s.label} aria-current={i === stepIndex ? "step" : undefined}
                  className="relative grid grid-cols-[24px_1fr] gap-x-3 pb-6 before:absolute before:top-6 before:bottom-0 before:left-[11.5px] before:w-px before:bg-border last:pb-0 last:before:hidden">
                  <span aria-hidden className={`flex size-6 items-center justify-center rounded-full text-[13px] font-semibold ${state === "done" ? "bg-primary text-primary-foreground" : state === "now" ? "border-2 border-primary text-primary" : "border border-input text-muted-foreground"}`}>
                    {state === "done" ? <Check className="size-4" /> : i + 1}
                  </span>
                  <div>
                    <p className={state === "later" ? "text-muted-foreground" : "font-semibold"}>{s.label}{state === "done" && <span className="sr-only"> 끝남</span>}</p>
                    {state === "done" && stepDates[i] && <p className="help">{formatDate(stepDates[i])}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </Section>
      )}

      {/* 자동 생성 계약서 */}
      <Section title="계약서">
        <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
          <dt className="text-muted-foreground">프로젝트</dt><dd>{title}</dd>
          <dt className="text-muted-foreground">의뢰인(갑)</dt><dd>{clientName}{c.client?.company_name ? ` (${c.client.company_name})` : ""}</dd>
          <dt className="text-muted-foreground">프리랜서(을)</dt><dd>{freelancerName}</dd>
          <dt className="text-muted-foreground">계약 금액</dt><dd>{amountText}</dd>
          <dt className="text-muted-foreground">작업 기간</dt><dd>{c.duration_days ? `${c.duration_days}일` : "-"}</dd>
          <dt className="text-muted-foreground">대금 지급</dt><dd>갑은 체결 뒤 계약 금액 전액을 워크브릿지에 결제(예치)한다. 갑이 완료 승인을 하면 수수료 10%를 뺀 금액을 을에게 지급한다.</dd>
          <dt className="text-muted-foreground">납품</dt><dd>을은 작업 기간 안에 결과물을 전달하고 납품을 요청한다.</dd>
          <dt className="text-muted-foreground">취소</dt><dd>양측 서명 전에는 갑이 취소할 수 있다.</dd>
          <dt className="text-muted-foreground">갑 서명</dt><dd>{c.client_signed_at ? formatDateTime(c.client_signed_at) : "서명 전"}</dd>
          <dt className="text-muted-foreground">을 서명</dt><dd>{c.freelancer_signed_at ? formatDateTime(c.freelancer_signed_at) : "서명 전"}</dd>
          <dt className="text-muted-foreground">작성일</dt><dd>{formatDate(c.created_at)}</dd>
        </dl>
      </Section>

      {(paid || payments.length > 0) && (
        <Section title="결제와 정산">
          {paid ? (
            <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
              <dt className="text-muted-foreground">결제 금액</dt><dd>{formatWon(paid.amount)}</dd>
              <dt className="text-muted-foreground">결제 시각</dt><dd>{paid.approved_at ? formatDateTime(paid.approved_at) : "-"}</dd>
              <dt className="text-muted-foreground">예치 상태</dt><dd>{ESCROW_STATUS_LABEL[paid.escrow_status]}</dd>
              {paid.escrow_status === "released" && (
                <>
                  <dt className="text-muted-foreground">수수료(10%)</dt><dd>{formatWon(paid.fee_amount ?? 0)}</dd>
                  <dt className="text-muted-foreground">프리랜서 정산</dt><dd>{formatWon(paid.payout_amount ?? 0)}</dd>
                  <dt className="text-muted-foreground">정산 시각</dt><dd>{paid.released_at ? formatDateTime(paid.released_at) : "-"}</dd>
                </>
              )}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">최근 결제 시도: {PAYMENT_STATUS_LABEL[payments[0].status]}</p>
          )}
          <Link href="/me/payments" className="text-sm text-primary hover:underline">결제 내역 전체 보기</Link>
        </Section>
      )}

      {reviews.length > 0 && (
        <Section title="이 거래의 리뷰">
          <ul className="cards">
            {reviews.map((r) => (
              <li key={r.reviewer_id} className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{r.reviewer_id === c.client_id ? clientName : freelancerName} · 별점 {r.rating}점</span>
                {r.tags.length > 0 && <span className="text-xs text-muted-foreground">{r.tags.join(", ")}</span>}
                <p className="whitespace-pre-wrap">{r.content}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

export default function ContractPage(props: PageProps<"/contracts/[id]">) {
  return (
    <main className="page">
      <Link href="/me/contracts" className="text-sm text-muted-foreground hover:text-foreground">← 내 계약</Link>
      <h1 className="t-h1">계약</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <Contract params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
