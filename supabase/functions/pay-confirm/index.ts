// 토스 결제 승인 서버 함수(RFP 3.6.2). Next.js Route Handler(/payments/toss/success)가 로그인한 사용자 토큰으로 부른다.
// 비밀 값: TOSS_SECRET_KEY(Supabase 함수 비밀, 테스트 키만 허용), SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY(자동).
// 순서: 사용자 확인 → 주문 조회(결제자 본인, 준비 또는 실패 기록 상태, 금액 일치) → 계약이 결제 대기인지 확인
//       → 토스 승인 → DB 반영(public.complete_payment, service_role만).
// 같은 주문을 두 번 승인하지 않는다: 토스 멱등 키(Idempotency-Key = 주문 번호), DB 함수의 done 검사.
// 토스가 결제를 거절(4xx)했을 때만 주문을 실패로 바꾼다. 5xx와 네트워크 오류는 승인 여부를 모르므로 주문을 그대로 둔다.
// 승인은 됐는데 DB 반영이 영구히 안 되면(계약 상태가 바뀜, 금액 불일치) 토스 결제를 취소한다.
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const TOSS = "https://api.tosspayments.com/v1/payments";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "METHOD" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ ok: false, code: "AUTH" }, 401);

  const body = await req.json().catch(() => ({}));
  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  const paymentKey = typeof body.paymentKey === "string" ? body.paymentKey : "";
  const amount = Number(body.amount);
  if (!orderId || !paymentKey || paymentKey.length > 200 || !Number.isInteger(amount)) return json({ ok: false, code: "INVALID" }, 400);

  const { data: pay } = await admin.from("payments")
    .select("id, contract_id, payer_id, amount, status, payment_key").eq("order_id", orderId).maybeSingle();
  if (!pay || pay.payer_id !== userData.user.id) return json({ ok: false, code: "NOT_FOUND" }, 404);
  if (pay.status === "done") {
    return pay.payment_key === paymentKey
      ? json({ ok: true, contractId: pay.contract_id, already: true })
      : json({ ok: false, code: "NOT_READY", contractId: pay.contract_id }, 409);
  }
  if (pay.status !== "ready" && pay.status !== "failed") return json({ ok: false, code: "NOT_READY", contractId: pay.contract_id }, 409);
  // 복귀 주소의 금액이 서버가 정한 주문 금액과 다르면 토스에 승인을 요청하지 않는다.
  if (amount !== pay.amount) return json({ ok: false, code: "AMOUNT_MISMATCH", contractId: pay.contract_id }, 400);
  // 취소된 계약이나 이미 진행 중인 계약의 주문은 토스에 보내지 않는다.
  const { data: contract } = await admin.from("contracts").select("status, agreed_amount").eq("id", pay.contract_id).maybeSingle();
  if (!contract || contract.status !== "awaiting_payment" || contract.agreed_amount !== pay.amount) {
    return json({ ok: false, code: "NOT_READY", contractId: pay.contract_id }, 409);
  }

  const sk = Deno.env.get("TOSS_SECRET_KEY") ?? "";
  if (!sk.startsWith("test_")) return json({ ok: false, code: "NOT_TEST_KEY", contractId: pay.contract_id }, 500);
  const headers = { Authorization: `Basic ${btoa(`${sk}:`)}`, "Content-Type": "application/json" };

  let toss: Record<string, unknown> = {};
  let status = 0;
  try {
    for (let i = 0; i < 3; i++) {
      const res = await fetch(`${TOSS}/confirm`, {
        method: "POST",
        headers: { ...headers, "Idempotency-Key": orderId },
        body: JSON.stringify({ paymentKey, orderId, amount: pay.amount }),
      });
      status = res.status;
      toss = await res.json().catch(() => ({}));
      if (status !== 409) break; // 409: 같은 멱등 키 요청이 처리 중이다. 잠시 뒤 다시 묻는다.
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  } catch (e) {
    console.error("toss confirm network error", String(e));
    return json({ ok: false, code: "TOSS_UNKNOWN", contractId: pay.contract_id }, 502);
  }
  if (status >= 400 && status < 500 && status !== 409) {
    console.warn("toss confirm rejected", status, toss.code);
    await admin.from("payments").update({ status: "failed" }).eq("id", pay.id).eq("status", "ready");
    return json({ ok: false, code: "TOSS_REJECTED", tossCode: toss.code ?? null, contractId: pay.contract_id }, 402);
  }
  if (status < 200 || status >= 300) {
    // 5xx나 계속된 409: 승인 여부를 모른다. 주문을 바꾸지 않고, 같은 요청을 다시 보내면 멱등 키로 같은 결과를 받는다.
    console.error("toss confirm unknown", status, toss.code);
    return json({ ok: false, code: "TOSS_UNKNOWN", contractId: pay.contract_id }, 502);
  }
  if (toss.status !== "DONE" || toss.orderId !== orderId || toss.totalAmount !== pay.amount) {
    console.error("toss confirm mismatch", toss.status);
    return json({ ok: false, code: "TOSS_MISMATCH", contractId: pay.contract_id }, 502);
  }

  const { error } = await admin.rpc("complete_payment", { p_order_id: orderId, p_payment_key: paymentKey, p_amount: pay.amount });
  if (!error) return json({ ok: true, contractId: pay.contract_id });

  // 반영 실패. 상태가 바뀐 영구 실패(check_violation)면 승인한 결제를 취소한다. 그 밖의 오류는 다시 시도하게 둔다.
  console.error("complete_payment failed", error.code, error.message);
  if (error.code === "23514") {
    const cancel = await fetch(`${TOSS}/${encodeURIComponent(paymentKey)}/cancel`, {
      method: "POST",
      headers: { ...headers, "Idempotency-Key": `cancel-${orderId}` },
      body: JSON.stringify({ cancelReason: "계약 상태가 바뀌어 결제를 반영하지 못함" }),
    }).catch(() => null);
    if (cancel?.ok) {
      await admin.from("payments").update({ status: "cancelled", payment_key: paymentKey }).eq("id", pay.id).neq("status", "done");
      return json({ ok: false, code: "REFUNDED", contractId: pay.contract_id }, 409);
    }
    console.error("toss cancel failed", cancel?.status);
  }
  return json({ ok: false, code: "APPLY_FAILED", contractId: pay.contract_id }, 500);
});
