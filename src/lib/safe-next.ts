// 로그인 뒤 돌아갈 주소(next)는 이 사이트 안의 경로만 받는다(외부 주소로 보내는 공격 방지).
export function safeNext(value: string | null | undefined, fallback = "/"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}
