// 로그인 뒤 돌아갈 주소(next)는 이 사이트 안의 경로만 받는다(외부 주소로 보내는 공격 방지).
// 브라우저는 탭과 줄바꿈을 지우고 \를 /로 읽는다. 그래서 문자열 앞부분만 보지 않고, 제어 문자를 거부한 뒤 URL로 풀어 출처를 비교한다.
export function safeNext(value: string | null | undefined, fallback = "/"): string {
  if (!value || /[\u0000-\u001F\u007F\\]/.test(value)) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  try {
    const base = "http://localhost";
    const u = new URL(value, base);
    if (u.origin !== base) return fallback;
    // "/.//evil.com"처럼 풀린 뒤에 "//"로 시작하는 경우도 막는다.
    const out = u.pathname + u.search + u.hash;
    if (out.startsWith("//") || out.startsWith("/\\")) return fallback;
    return out;
  } catch {
    return fallback;
  }
}
