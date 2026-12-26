"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { requestPasswordReset, type ResetState } from "@/app/actions/auth";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// "다른 이메일 입력"을 누르면 key를 바꿔 처음 상태로 돌린다.
export function ForgotForm() {
  const [round, setRound] = useState(0);
  return <Inner key={round} restart={() => setRound((n) => n + 1)} />;
}

function Inner({ restart }: { restart: () => void }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(requestPasswordReset, {});
  const back = <Link className={buttonVariants({ variant: "ghost" })} href="/login">로그인으로 돌아가기</Link>;
  if (state.sent) {
    return (
      <div className="panel flex flex-col gap-3">
        <div role="status" className="notice">
          <p className="font-semibold">입력한 이메일로 가입한 계정이 있으면 재설정 메일을 보냈습니다.</p>
          <p>지금 쓰는 이 브라우저에서 메일의 링크를 열어 새 비밀번호를 설정해 주세요. 메일이 오지 않으면 1분 뒤에 다시 보내 주세요.</p>
        </div>
        <form action={action} className="flex flex-col">
          <input type="hidden" name="email" value={state.email} />
          <Button type="submit" variant="outline" disabled={pending} aria-busy={pending}>{pending ? "보내는 중" : "메일 다시 보내기"}</Button>
        </form>
        <Button type="button" variant="ghost" onClick={restart}>다른 이메일 입력</Button>
        {back}
      </div>
    );
  }
  return (
    <form action={action} className="panel flex flex-col gap-6">
      <p>가입한 이메일을 입력하면 비밀번호 재설정 링크를 메일로 보냅니다.</p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">이메일</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.email}
          aria-invalid={!!state.error} aria-describedby={state.error ? "email-error" : undefined} />
        {state.error && <p id="email-error" role="alert" className="text-sm text-destructive">{state.error}</p>}
      </div>
      <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? "보내는 중" : "재설정 메일 보내기"}</Button>
      {back}
    </form>
  );
}
