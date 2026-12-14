// 토스 결제 성공 복귀(Route Handler, RFP 3.6.2). 쿼리: paymentKey, orderId, amount.
// 1) 로그인한 사용자 권한으로 주문을 읽어(RLS: 결제자와 당사자만) 금액이 서버 주문과 같은지 먼저 본다.
// 2) 승인은 Supabase 서버 함수 pay-confirm이 한다(토스 시크릿 키는 그곳에만 있다). 사용자 토큰을 함께 보낸다.
// 3) 결과에 따라 계약 화면으로 보낸다. 승인 결과를 화면 주소로만 알리고, DB가 정본이다.
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const paymentKey = searchParams.get("paymentKey") ?? "";
  const orderId = searchParams.get("orderId") ?? "";
  const amount = Number(searchParams.get("amount"));
  const to = (path: string) => NextResponse.redirect(new URL(path, origin));

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return to(`/login?next=${encodeURIComponent("/me/contracts")}`);
  if (!paymentKey || !orderId || !Number.isInteger(amount)) return to("/me/payments?error=invalid");

  const { data: pay } = await supabase.from("payments").select("contract_id, amount, status").eq("order_id", orderId).maybeSingle();
  if (!pay) return to("/me/payments?error=invalid");
  const back = `/contracts/${pay.contract_id}`;
  if (pay.status === "done") return to(`${back}?done=paid`);
  if (pay.amount !== amount) return to(`${back}?error=amount`);

  const { data, error } = await supabase.functions.invoke("pay-confirm", { body: { orderId, paymentKey, amount } });
  if (error || !data?.ok) {
    // 2xx가 아닌 응답은 본문이 error.context(Response)에 있다.
    let body: { code?: unknown } | null = data ?? null;
    const ctx = (error as { context?: unknown } | null)?.context;
    if (!body && ctx instanceof Response) body = await ctx.json().catch(() => null);
    const code = typeof body?.code === "string" ? body.code : "";
    const reason = code === "TOSS_REJECTED" ? "rejected" : code === "REFUNDED" ? "refunded" : "payment";
    return to(`${back}?error=${reason}`);
  }
  return to(`${back}?done=paid`);
}
