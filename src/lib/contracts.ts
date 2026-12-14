// 계약, 결제, 리뷰의 상태 이름과 선택지(RFP 3.6, 3.7). 서버와 브라우저 어디서나 쓴다.
// 리뷰 태그 목록은 DB 제약(reviews_tags_check, 20261214000001)과 같아야 한다.
export type ContractStatus =
  | "amount_proposed" | "amount_declined" | "awaiting_signature" | "awaiting_payment"
  | "in_progress" | "delivery_requested" | "completed" | "cancelled";

export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  amount_proposed: "합의 금액 조율",
  amount_declined: "금액 거부로 종료",
  awaiting_signature: "서명 대기",
  awaiting_payment: "결제 대기",
  in_progress: "작업 중",
  delivery_requested: "납품 확인 대기",
  completed: "완료",
  cancelled: "취소",
};

export type PaymentStatus = "ready" | "done" | "failed" | "cancelled";
export type EscrowStatus = "none" | "held" | "released" | "refunded";

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  ready: "결제 대기",
  done: "결제 완료",
  failed: "결제 실패",
  cancelled: "결제 취소",
};

export const ESCROW_STATUS_LABEL: Record<EscrowStatus, string> = {
  none: "",
  held: "예치 중",
  released: "정산 완료",
  refunded: "환불",
};

export const FEE_RATE = 0.1;

// 리뷰 태그: 의뢰인이 프리랜서를, 프리랜서가 의뢰인을 평가할 때 고르는 목록(최대 5개).
export const REVIEW_TAGS = {
  client: ["결과물 품질이 좋아요", "일정을 잘 지켜요", "소통이 빨라요", "요구사항을 잘 이해해요", "다시 맡기고 싶어요"],
  freelancer: ["요구사항이 명확해요", "피드백이 빨라요", "결제가 깔끔해요", "일정을 배려해요", "다시 함께하고 싶어요"],
} as const;

export const REVIEW_CONTENT_MAX = 2000;

export function formatWon(won: number): string {
  return `${won.toLocaleString("ko-KR")}원`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}
