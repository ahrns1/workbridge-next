"use client";
import { useActionState } from "react";
import Link from "next/link";
import { signUp, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SignupForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signUp, {});
  if (state.notice) return <p role="status" className="text-sm">{state.notice}</p>;
  return (
    <div className="flex flex-col gap-6">
      <form action={action} className="panel flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">이름</Label>
          <Input id="name" name="name" maxLength={50} autoComplete="name" required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">이메일</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">비밀번호 (8자 이상)</Label>
          <Input id="password" name="password" type="password" minLength={8} autoComplete="new-password" required />
        </div>
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? "가입 중" : "가입하기"}</Button>
      </form>
      <p className="text-sm text-muted-foreground">
        이미 계정이 있으신가요? <Link className="text-primary underline-offset-4 hover:underline" href={`/login?next=${encodeURIComponent(next)}`}>로그인</Link>
      </p>
    </div>
  );
}
