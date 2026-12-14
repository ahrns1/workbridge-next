// 결제 내역(RFP 3.6.2): 의뢰인은 낸 결제, 프리랜서는 받을(받은) 정산. 결제는 RLS로 결제자와 계약 당사자만 읽힌다.
import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  ESCROW_STATUS_LABEL, PAYMENT_STATUS_LABEL, formatDateTime, formatWon, type EscrowStatus, type PaymentStatus,
} from "@/lib/contracts";

export const metadata = { title: "결제 내역 | 워크브릿지" };

type Row = {
  order_id: string;
  amount: number;
  status: PaymentStatus;
  escrow_status: EscrowStatus;
  fee_amount: number | null;
  payout_amount: number | null;
  approved_at: string | null;
  released_at: string | null;
  created_at: string;
  payer_id: string;
  contract: { id: string; project: { title: string } | null } | null;
};

async function List({ searchParams }: { searchParams: PageProps<"/me/payments">["searchParams"] }) {
  const [user, sp] = await Promise.all([requireUser("/me/payments"), searchParams]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("payments")
    .select("order_id, amount, status, escrow_status, fee_amount, payout_amount, approved_at, released_at, created_at, payer_id, contract:contracts(id, project:projects(title))")
    .neq("status", "cancelled")
    .order("created_at", { ascending: false });
  const rows = (data as Row[] | null) ?? [];
  const paidTotal = rows.filter((r) => r.status === "done" && r.payer_id === user.id).reduce((n, r) => n + r.amount, 0);
  const payoutTotal = rows.filter((r) => r.escrow_status === "released" && r.payer_id !== user.id).reduce((n, r) => n + (r.payout_amount ?? 0), 0);

  return (
    <>
      {sp.error === "invalid" && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">결제 정보를 확인하지 못했습니다.</p>}
      {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">결제 내역을 불러오지 못했습니다.</p>}
      <p className="text-sm text-muted-foreground">결제한 금액 합계 {formatWon(paidTotal)} · 정산받은 금액 합계 {formatWon(payoutTotal)}</p>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm">결제 내역이 없습니다.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-2 pr-3 font-medium">프로젝트</th>
                <th className="py-2 pr-3 font-medium">구분</th>
                <th className="py-2 pr-3 font-medium">금액</th>
                <th className="py-2 pr-3 font-medium">상태</th>
                <th className="py-2 font-medium">시각</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const mine = r.payer_id === user.id;
                return (
                  <tr key={r.order_id} className="border-b border-border align-top">
                    <td className="py-2 pr-3">
                      {r.contract ? <Link href={`/contracts/${r.contract.id}`} className="hover:underline">{r.contract.project?.title ?? "프로젝트"}</Link> : "-"}
                    </td>
                    <td className="py-2 pr-3">{mine ? "결제" : "정산"}</td>
                    <td className="py-2 pr-3">
                      {formatWon(r.amount)}
                      {r.escrow_status === "released" && (
                        <span className="block text-xs text-muted-foreground">수수료 {formatWon(r.fee_amount ?? 0)} · 지급 {formatWon(r.payout_amount ?? 0)}</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {PAYMENT_STATUS_LABEL[r.status]}
                      {ESCROW_STATUS_LABEL[r.escrow_status] && <span className="block text-xs text-muted-foreground">{ESCROW_STATUS_LABEL[r.escrow_status]}</span>}
                    </td>
                    <td className="py-2">{formatDateTime(r.released_at ?? r.approved_at ?? r.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">토스페이먼츠 테스트 결제입니다. 정산은 시연용 기록이며 실제 송금은 없습니다.</p>
    </>
  );
}

export default function MyPaymentsPage(props: PageProps<"/me/payments">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold">결제 내역</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
