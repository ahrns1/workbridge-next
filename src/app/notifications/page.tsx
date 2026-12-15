// 알림 목록(RFP 3.3): 지원 알림 5종, 계약 단계 알림, 핵심 조건 변경 알림(N-05). 누르면 읽음으로 바뀌고 해당 화면으로 간다. 모두 읽음 버튼.
// 알림은 RLS로 본인 것만 읽힌다. 헤더의 읽지 않음 숫자와 같은 값을 쓴다.
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { openNotification, markAllNotificationsRead } from "@/app/actions/notification";
import { Button } from "@/components/ui/button";

export const metadata = { title: "알림 | 워크브릿지" };

type NotificationType =
  | "application_received" | "application_accepted" | "application_rejected" | "application_auto_rejected" | "project_closed"
  | "amount_proposed" | "amount_agreed" | "amount_declined" | "contract_signed" | "contract_cancelled"
  | "payment_done" | "delivery_requested" | "contract_completed" | "review_received" | "project_terms_changed";

const MESSAGE: Record<NotificationType, string> = {
  application_received: "새 지원자가 있습니다.",
  application_accepted: "지원이 수락되었습니다.",
  application_rejected: "지원이 거절되었습니다.",
  application_auto_rejected: "다른 지원자가 수락되어 지원이 마감되었습니다.",
  project_closed: "모집이 마감되어 지원이 종료되었습니다.",
  amount_proposed: "의뢰인이 합의 금액을 제시했습니다. 동의하거나 거부해 주세요.",
  amount_agreed: "프리랜서가 금액에 동의했습니다. 계약서에 서명해 주세요.",
  amount_declined: "프리랜서가 금액을 거부했습니다. 프로젝트가 다시 모집 중입니다.",
  contract_signed: "상대방이 계약서에 서명했습니다.",
  contract_cancelled: "의뢰인이 계약을 취소했습니다.",
  payment_done: "의뢰인이 결제를 마쳤습니다. 작업을 시작해 주세요.",
  delivery_requested: "프리랜서가 납품을 요청했습니다. 확인하고 완료 승인해 주세요.",
  contract_completed: "완료 승인되어 정산되었습니다. 리뷰를 남겨 주세요.",
  review_received: "새 리뷰를 받았습니다.",
  project_terms_changed: "지원한 프로젝트의 조건(예산, 기간)이 바뀌었습니다. 확인해 주세요.",
};

type Row = {
  id: string;
  type: NotificationType;
  read_at: string | null;
  created_at: string;
  project: { title: string } | null;
};

function timeText(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

async function NotificationList({ searchParams }: { searchParams: PageProps<"/notifications">["searchParams"] }) {
  const [user, sp] = await Promise.all([requireUser("/notifications"), searchParams]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, type, read_at, created_at, project:projects(title)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = (data as Row[] | null) ?? [];
  const unread = rows.filter((n) => !n.read_at).length;

  return (
    <>
      {typeof sp.read === "string" && <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">알림을 모두 읽음으로 바꿨습니다.</p>}
      {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">알림을 불러오지 못했습니다.</p>}
      <div className="flex items-center justify-between gap-3">
        <p aria-live="polite" className="text-sm text-muted-foreground">읽지 않음 {unread}개 · 최근 {rows.length}개</p>
        {unread > 0 && (
          <form action={markAllNotificationsRead}>
            <Button type="submit" variant="outline" size="sm">모두 읽음</Button>
          </form>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm">아직 받은 알림이 없습니다.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((n) => (
            <li key={n.id}>
              <form action={openNotification}>
                <input type="hidden" name="id" value={n.id} />
                <button type="submit" data-unread={n.read_at ? undefined : "1"}
                  className="flex w-full items-start gap-3 rounded-xl border border-border p-4 text-left text-sm transition-colors hover:border-primary/50 data-[unread]:border-primary/40 data-[unread]:bg-primary/5">
                  <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-destructive"}`} />
                  <span className="flex flex-1 flex-col gap-1">
                    <span className={n.read_at ? "" : "font-semibold"}>
                      {!n.read_at && <span className="sr-only">읽지 않음, </span>}
                      {MESSAGE[n.type]}
                    </span>
                    <span className="text-muted-foreground">{n.project?.title ?? "삭제된 프로젝트"} · {timeText(n.created_at)}</span>
                  </span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function NotificationsPage(props: PageProps<"/notifications">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold">알림</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <NotificationList searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
