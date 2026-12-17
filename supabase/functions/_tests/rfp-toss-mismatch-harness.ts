// RFP 답변 칸 178 "토스가 승인한 금액까지 대조한다"의 실제 동작 결과(2026-12-17).
// 배포한 결제 승인 함수 파일(supabase/functions/pay-confirm/index.ts)을 고치지 않고 그대로 Deno로 실행한다.
// 토스 API는 부르지 않는다. 함수가 토스로 보내려는 요청을 가로채고, 승인 응답 전체를 시험이 만든다.
// 응답 금액은 환경변수 FAKE_TOSS_AMOUNT로 정한다. 함수가 토스에 보낸 요청 본문은 그대로 출력한다.
// 그 밖의 요청(로컬 Supabase 인증, DB)은 실제로 보낸다. 실행은 e2e-demo/rfp-toss-mismatch-local.sh가 한다.
const realFetch = globalThis.fetch;
const fakeAmount = Number(Deno.env.get("FAKE_TOSS_AMOUNT"));

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("https://api.tosspayments.com/")) {
    const sent = JSON.parse(String(init?.body ?? "{}"));
    console.log(`[토스로 보낼 요청, 시험이 가로챔] ${url.replace("https://api.tosspayments.com", "")} 금액 ${sent.amount}, 주문 ${sent.orderId}`);
    if (!url.endsWith("/confirm")) {
      console.log("[토스 응답, 시험이 만듦] 취소 요청은 이 시험의 대상이 아님: 실패로 응답");
      return new Response(JSON.stringify({ code: "NOT_IN_TEST" }), { status: 400 });
    }
    const body = { status: "DONE", orderId: sent.orderId, paymentKey: sent.paymentKey, totalAmount: fakeAmount, method: "카드" };
    console.log(`[토스 응답, 시험이 만듦] 200 DONE, 승인 금액 ${fakeAmount}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return realFetch(input, init);
};

await import("../pay-confirm/index.ts");
