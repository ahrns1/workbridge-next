"use client";
import { useActionState } from "react";
import { updatePassword, type NewPasswordState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ResetForm() {
  const [state, action, pending] = useActionState<NewPasswordState, FormData>(updatePassword, {});
  return (
    <form action={action} className="panel flex flex-col gap-6">
      <p>새로 쓸 비밀번호를 두 번 입력해 주세요. 바꾸면 모든 기기에서 로그아웃됩니다.</p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">새 비밀번호 (8자 이상)</Label>
        <Input id="password" name="password" type="password" minLength={8} autoComplete="new-password" required
          aria-invalid={!!state.passwordError} aria-describedby={state.passwordError ? "password-error" : undefined} />
        {state.passwordError && <p id="password-error" role="alert" className="text-sm text-destructive">{state.passwordError}</p>}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password_confirm">새 비밀번호 확인</Label>
        <Input id="password_confirm" name="password_confirm" type="password" minLength={8} autoComplete="new-password" required
          aria-invalid={!!state.confirmError} aria-describedby={state.confirmError ? "confirm-error" : undefined} />
        {state.confirmError && <p id="confirm-error" role="alert" className="text-sm text-destructive">{state.confirmError}</p>}
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? "바꾸는 중" : "비밀번호 변경"}</Button>
    </form>
  );
}
