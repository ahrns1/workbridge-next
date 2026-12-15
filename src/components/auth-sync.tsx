"use client";
// 다른 탭에서 로그인이나 로그아웃을 하면 이 탭의 머리글과 화면은 옛 상태로 남는다(2026-12-15 사용자 시험).
// 탭에 다시 들어올 때 로그인 쿠키가 바뀌었으면 화면을 서버에서 다시 받는다. 입력 중인 칸은 그대로 둔다.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Supabase 세션 쿠키(sb-<프로젝트>-auth-token, 나뉘면 .0 .1)를 모아 비교용 문자열로 만든다. 값은 이 탭 메모리에서만 비교한다.
function authCookie(): string {
  return document.cookie
    .split("; ")
    .filter((c) => /^sb-[^=]*-auth-token(\.\d+)?=/.test(c))
    .sort()
    .join("; ");
}

export function AuthSync() {
  const router = useRouter();
  useEffect(() => {
    let seen = authCookie();
    const check = () => {
      if (document.visibilityState !== "visible") return;
      const now = authCookie();
      if (now !== seen) {
        seen = now;
        router.refresh();
      }
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [router]);
  return null;
}
