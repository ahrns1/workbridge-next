// 지원서 상태 이름과 형식(RFP 3.2.4). 서버와 브라우저 어디서나 쓴다.
export type ApplicationStatus = "pending" | "accepted" | "rejected" | "auto_rejected" | "deadline_rejected";

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  pending: "검토 대기",
  accepted: "수락됨",
  rejected: "거절됨",
  auto_rejected: "다른 지원자 수락으로 마감",
  deadline_rejected: "모집 마감으로 종료",
};

export const COVER_LETTER_MAX = 3000;
