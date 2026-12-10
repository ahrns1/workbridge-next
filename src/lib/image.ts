// 다른 사용자가 넣은 이미지 주소는 허용한 출처일 때만 화면에 그린다(외부 추적 이미지 방지).
const ALLOWED_HOSTS = [new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://invalid").host];
const ALLOWED_SUFFIXES = [".googleusercontent.com"];

export function safeImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    if (ALLOWED_HOSTS.includes(u.host) || ALLOWED_SUFFIXES.some((s) => u.host.endsWith(s))) return u.toString();
    return null;
  } catch {
    return null;
  }
}
