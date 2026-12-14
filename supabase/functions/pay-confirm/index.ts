// 토스 결제 승인 서버 함수(RFP 3.6.2). Next.js Route Handler(/payments/toss/success)가 로그인한 사용자 토큰으로 부른다.
// 비밀 값: TOSS_SECRET_KEY(Supabase 함수 비밀, 테스트 키만 허용), SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY(자동).
// 순서: 사용자 확인 → 주문 조회(결제자 본인, 준비 상태, 금액 일치) → 토스 승인 → DB 반영(public.complete_payment, service_role만).
// 같은 주문을 두 번 승인하지 않는다: 토스 멱등 키(Idempotency-Key = 주문 번호), DB 함수의 done 검사.
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "METHOD" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ ok: false, code: "AUTH" }, 401);

  const body = await req.json().catch(() => ({}));
  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  const paymentKey = typeof body.paymentKey === "string" ? body.paymentKey : "";
  const amount = Number(body.amount);
  if (!orderId || !paymentKey || paymentKey.length > 200 || !Number.isInteger(amount)) return json({ ok: false, code: "INVALID" }, 400);

  const { data: pay } = await admin.from("payments")
    .select("id, contract_id, payer_id, amount, status").eq("order_id", orderId).maybeSingle();
  if (!pay || pay.payer_id !== userData.user.id) return json({ ok: false, code: "NOT_FOUND" }, 404);
  if (pay.status === "done") return json({ ok: true, contractId: pay.contract_id, already: true });
  if (pay.status !== "ready") return json({ ok: false, code: "NOT_READY", contractId: pay.contract_id }, 409);
  // 복귀 주소의 금액이 서버가 정한 주문 금액과 다르면 토스에 승인을 요청하지 않는다.
  if (amount !== pay.amount) return json({ ok: false, code: "AMOUNT_MISMATCH", contractId: pay.contract_id }, 400);

  const sk = Deno.env.get("TOSS_SECRET_KEY") ?? "";
  if (!sk.startsWith("test_")) return json({ ok: false, code: "NOT_TEST_KEY", contractId: pay.contract_id }, 500);

  let toss: Record<string, unknown> = {};
  let res: Response | null = null;
  for (let i = 0; i < 3; i++) {
    res = await fetch("https://api.tosspayments.com/v1/payments/confirm", {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${sk}:`)}`, "Content-Type": "application/json", "Idempotency-Key": orderId },
      body: JSON.stringify({ paymentKey, orderId, amount: pay.amount }),
    });
    toss = await res.json().catch(() => ({}));
    if (res.status !== 409) break; // 409: 같은 멱등 키 요청이 처리 중이다. 잠시 뒤 다시 묻는다.
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  if (!res || !res.ok) {
    console.warn("toss confirm rejected", res?.status, toss.code);
    await admin.from("payments").update({ status: "failed" }).eq("id", pay.id).eq("status", "ready");
    return json({ ok: false, code: "TOSS_REJECTED", tossCode: toss.code ?? null, contractId: pay.contract_id }, 402);
  }
  if (toss.status !== "DONE" || toss.orderId !== orderId || toss.totalAmount !== pay.amount) {
    console.error("toss confirm mismatch", toss.status);
    return json({ ok: false, code: "TOSS_MISMATCH", contractId: pay.contract_id }, 502);
  }

  const { error } = await admin.rpc("complete_payment", { p_order_id: orderId, p_payment_key: paymentKey, p_amount: pay.amount });
  if (error) {
    // 토스 승인은 끝났고 DB 반영만 실패했다. 같은 요청을 다시 보내면 토스 멱등 키로 같은 결과를 받고 반영을 다시 시도한다.
    console.error("complete_payment failed", error.message);
    return json({ ok: false, code: "APPLY_FAILED", contractId: pay.contract_id }, 500);
  }
  return json({ ok: true, contractId: pay.contract_id });
});
