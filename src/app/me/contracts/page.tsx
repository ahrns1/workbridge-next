// 내 계약 목록: 의뢰인과 프리랜서 모두. 계약은 RLS로 당사자만 읽힌다.
import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/projects";
import { CONTRACT_STATUS_LABEL, formatWon, type ContractStatus } from "@/lib/contracts";

export const metadata = { title: "내 계약 | 워크브릿지" };

type Row = {
  id: string;
  status: ContractStatus;
  agreed_amount: number | null;
  client_id: string;
  created_at: string;
  project: { title: string } | null;
  client: { name: string } | null;
  freelancer: { name: string } | null;
};

// 내가 처리할 차례인 상태(역할별).
const MY_TURN: Record<"client" | "freelancer", ContractStatus[]> = {
  client: ["amount_proposed", "awaiting_signature", "awaiting_payment", "delivery_requested", "completed"],
  freelancer: ["amount_proposed", "awaiting_signature", "in_progress", "completed"],
};

async function List({ searchParams }: { searchParams: PageProps<"/me/contracts">["searchParams"] }) {
  const [user, sp] = await Promise.all([requireUser("/me/contracts"), searchParams]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("contracts")
    .select("id, status, agreed_amount, client_id, created_at, project:projects(title), client:profiles!contracts_client_id_fkey(name), freelancer:profiles!contracts_freelancer_id_fkey(name)")
    .order("created_at", { ascending: false });
  const rows = (data as Row[] | null) ?? [];
  return (
    <>
      {sp.error === "forbidden" && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">계약을 찾지 못했습니다.</p>}
      {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">계약을 불러오지 못했습니다.</p>}
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm">
          아직 계약이 없습니다. 의뢰인이 지원을 수락하면 계약이 만들어집니다.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => {
            const role = r.client_id === user.id ? "client" : "freelancer";
            const other = role === "client" ? r.freelancer?.name : r.client?.name;
            const turn = MY_TURN[role].includes(r.status);
            return (
              <li key={r.id}>
                <Link href={`/contracts/${r.id}`} className="flex flex-col gap-1 rounded-xl border border-border p-4 hover:border-primary">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{r.project?.title ?? "프로젝트"}</span>
                    <span className={`rounded-md border px-2 py-0.5 text-xs ${turn ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>
                      {CONTRACT_STATUS_LABEL[r.status]}
                    </span>
                  </div>
                  <span className="text-sm text-muted-foreground">
                    {role === "client" ? "프리랜서" : "의뢰인"} {other || "-"} · 금액 {r.agreed_amount ? formatWon(r.agreed_amount) : "제시 전"} · {formatDate(r.created_at)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function MyContractsPage(props: PageProps<"/me/contracts">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold">내 계약</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
