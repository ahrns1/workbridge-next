"use client";
// 로그아웃 버튼. 서버 처리 동안 "로그아웃 중"으로 바꾸고 다시 누를 수 없게 한다.
// 진행 표시가 없으면 반응이 없어 보여 여러 번 누르게 된다(2026-12-15 로그에서 25번 연속 요청).
import { useFormStatus } from "react-dom";
import { buttonVariants } from "@/components/ui/button";

export function SignOutButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending}
      className={buttonVariants({ variant: "outline", size: "sm" })}>
      {pending ? "로그아웃 중" : "로그아웃"}
    </button>
  );
}
