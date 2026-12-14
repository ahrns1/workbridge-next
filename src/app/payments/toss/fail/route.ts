// 토스 결제 실패 복귀(Route Handler). 쿼리: code, message, orderId.
// 결제자 본인의 준비 주문을 실패로 기록하고 계약 화면으로 보낸다. 다시 결제하면 새 주문을 만든다.
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const orderId = searchParams.get("orderId") ?? "";
  const code = searchParams.get("code") ?? "";
  const supabase = await createClient();
  if (!orderId) return NextResponse.redirect(new URL("/me/payments?error=invalid", origin));
  const { data: contractId, error } = await supabase.rpc("fail_payment", { p_order_id: orderId });
  if (error || !contractId) return NextResponse.redirect(new URL("/me/payments?error=invalid", origin));
  const reason = code === "PAY_PROCESS_CANCELED" || code === "USER_CANCEL" ? "canceled" : "rejected";
  return NextResponse.redirect(new URL(`/contracts/${contractId}?error=${reason}`, origin));
}
