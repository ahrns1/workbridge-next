"use client";
import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { signIn, type FormState } from "@/app/actions/auth";
import { createClient } from "@/lib/supabase/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ERRORS: Record<string, string> = {
  callback: "로그인을 끝내지 못했습니다. 다시 시도해 주세요.",
  provider: "Google 로그인이 취소되었거나 실패했습니다.",
};

export function LoginForm({ next, errorKey }: { next: string; errorKey: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signIn, {});
  const [googlePending, setGooglePending] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  // Google 화면에서 브라우저 뒤로 가기로 돌아오면 브라우저가 저장한 화면이 그대로 열려
  // 버튼이 "Google로 이동 중"으로 멈춘다. 저장 화면에서 돌아올 때 버튼을 되돌린다.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => {
      if (e.persisted) setGooglePending(false);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function google() {
    setGooglePending(true);
    setGoogleError(null);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) {
      setGoogleError(`Google 로그인을 시작하지 못했습니다. (${error.message})`);
      setGooglePending(false);
    }
  }

  const message = state.error ?? googleError ?? (errorKey ? ERRORS[errorKey] ?? ERRORS.callback : null);

  return (
    <div className="flex flex-col gap-6">
      <Button type="button" variant="outline" onClick={google} disabled={googlePending} aria-busy={googlePending}>
        {googlePending ? "Google로 이동 중" : "Google로 계속하기"}
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />또는 이메일로<span className="h-px flex-1 bg-border" />
      </div>
      <form action={action} className="panel flex flex-col gap-6">
        <input type="hidden" name="next" value={next} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">이메일</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">비밀번호</Label>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
        <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? "로그인 중" : "로그인"}</Button>
        <Link className={buttonVariants({ variant: "ghost" })} href="/forgot-password">비밀번호 찾기</Link>
      </form>
      <p className="text-sm text-muted-foreground">
        계정이 없으신가요? <Link className="text-primary underline-offset-4 hover:underline" href={`/signup?next=${encodeURIComponent(next)}`}>회원가입</Link>
      </p>
    </div>
  );
}
