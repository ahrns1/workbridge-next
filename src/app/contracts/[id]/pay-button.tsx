"use client";
// 토스페이먼츠 결제창(SDK v2 standard, 카드). 서버가 만든 주문(금액 포함)으로만 연다.
// 성공하면 토스가 /payments/toss/success?paymentKey&orderId&amount로, 실패하면 /payments/toss/fail로 보낸다.
import { useState } from "react";
import { preparePayment } from "@/app/actions/contract";
import { TOSS_CLIENT_KEY } from "@/lib/toss";
import { Button } from "@/components/ui/button";

type TossPayment = { requestPayment(req: Record<string, unknown>): Promise<void> };
type TossFactory = (clientKey: string) => { payment(o: { customerKey: string }): TossPayment };
declare global { interface Window { TossPayments?: TossFactory } }

const SDK = "https://js.tosspayments.com/v2/standard";

function loadSdk(): Promise<TossFactory> {
  if (window.TossPayments) return Promise.resolve(window.TossPayments);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SDK;
    s.onload = () => (window.TossPayments ? resolve(window.TossPayments) : reject(new Error("sdk")));
    s.onerror = () => reject(new Error("sdk"));
    document.head.appendChild(s);
  });
}

export function PayButton({ contractId, label }: { contractId: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function pay() {
    setBusy(true);
    setError("");
    try {
      const order = await preparePayment(contractId);
      if ("error" in order) { setError(order.error); return; }
      const Toss = await loadSdk();
      const payment = Toss(TOSS_CLIENT_KEY).payment({ customerKey: `wb-${crypto.randomUUID()}` });
      const origin = window.location.origin;
      await payment.requestPayment({
        method: "CARD",
        amount: { currency: "KRW", value: order.amount },
        orderId: order.orderId,
        orderName: order.orderName,
        successUrl: `${origin}/payments/toss/success`,
        failUrl: `${origin}/payments/toss/fail`,
      });
    } catch (e) {
      // 사용자가 결제창을 닫으면 여기로 온다(USER_CANCEL). 주문은 준비 상태로 남아 다시 결제할 수 있다.
      const code = (e as { code?: string }).code;
      setError(code === "USER_CANCEL" ? "결제를 취소했습니다. 다시 결제할 수 있습니다." : "결제창을 열지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" onClick={pay} disabled={busy} aria-busy={busy}>{busy ? "결제창 여는 중" : label}</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">토스페이먼츠 테스트 결제입니다. 실제로 돈이 나가지 않습니다.</p>
    </div>
  );
}
