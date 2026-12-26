"use server";
// 이메일 로그인, 이메일 가입, 로그아웃. 비밀번호는 Supabase Auth만 다룬다(앱 표에 저장하지 않는다).
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isRecoverySession, pathAfterLogin } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";

export type FormState = { error?: string; notice?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function loginErrorMessage(code: string | undefined, message: string): string {
  if (code === "invalid_credentials") return "이메일 또는 비밀번호가 맞지 않습니다.";
  if (code === "email_not_confirmed") return "가입 확인 메일의 링크를 먼저 눌러 주세요.";
  if (code === "over_request_rate_limit") return "요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.";
  return `로그인하지 못했습니다. (${message})`;
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(String(formData.get("next") ?? ""));
  if (!EMAIL_RE.test(email) || !password) return { error: "이메일과 비밀번호를 입력해 주세요." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: loginErrorMessage(error?.code, error?.message ?? "") };
  // 모든 화면이 함께 쓰는 머리글(로그인 메뉴)을 다시 그린다. 없으면 브라우저에 저장된 옛 머리글이 남는다.
  revalidatePath("/", "layout");
  redirect(await pathAfterLogin(data.user.id, next));
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!name || name.length > 50) return { error: "이름을 1~50자로 입력해 주세요." };
  if (!EMAIL_RE.test(email)) return { error: "이메일 형식을 확인해 주세요." };
  if (password.length < 8) return { error: "비밀번호는 8자 이상이어야 합니다." };

  const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { name },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/")}`,
    },
  });
  if (error) {
    if (error.code === "signup_disabled") return { error: "지금은 새 가입을 받지 않습니다. 운영자에게 문의해 주세요." };
    if (/not authorized/i.test(error.message))
      return { error: "이 이메일로는 확인 메일을 보낼 수 없습니다. Google로 가입하거나 운영자에게 문의해 주세요." };
    if (error.code === "weak_password") return { error: "비밀번호가 너무 약합니다. 더 길고 다양한 문자로 정해 주세요." };
    return { error: `가입하지 못했습니다. (${error.message})` };
  }
  // 이메일 확인을 켠 경우 세션이 없다. 확인 메일 안내를 보인다.
  if (!data.session) return { notice: `${email}로 확인 메일을 보냈습니다. 메일의 링크를 누르면 가입이 끝납니다.` };
  revalidatePath("/", "layout");
  redirect(await pathAfterLogin(data.user!.id, "/"));
}

export type ResetState = { error?: string; email?: string; sent?: boolean };

// 비밀번호 찾기. 계정이 있는지 알려 주지 않으려고 메일을 못 보낸 경우에도 같은 안내를 보인다. 원인은 서버 기록에만 남긴다.
export async function requestPasswordReset(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!EMAIL_RE.test(email)) return { error: "이메일 형식을 확인해 주세요.", email };
  const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/reset-password")}`,
  });
  if (error?.code === "over_request_rate_limit") return { error: "요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.", email };
  if (error) console.error("비밀번호 재설정 메일 발송 실패", error.code ?? error.status);
  return { sent: true, email };
}

export type NewPasswordState = { passwordError?: string; confirmError?: string; error?: string };

export async function updatePassword(_prev: NewPasswordState, formData: FormData): Promise<NewPasswordState> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { passwordError: "비밀번호는 8자 이상이어야 합니다." };
  if (password !== String(formData.get("password_confirm") ?? "")) return { confirmError: "두 비밀번호가 같지 않습니다." };
  if (!(await isRecoverySession())) redirect("/reset-password");
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error?.code === "same_password") return { passwordError: "지금 쓰는 비밀번호와 다른 비밀번호를 입력해 주세요." };
  if (error?.code === "weak_password") return { passwordError: "비밀번호가 너무 약합니다. 더 길고 다양한 문자로 정해 주세요." };
  if (error) {
    console.error("비밀번호 변경 실패", error.code ?? error.status);
    return { error: "비밀번호를 바꾸지 못했습니다. 잠시 뒤 다시 시도해 주세요." };
  }
  // 다른 기기에 남은 로그인도 모두 끝낸다.
  const { error: outError } = await supabase.auth.signOut({ scope: "global" });
  if (outError) console.error("전체 로그아웃 실패", outError.code ?? outError.status);
  revalidatePath("/", "layout");
  redirect("/reset-password?done=1");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // 로그아웃은 서버에서 바로 끝나도, 머리글을 다시 그리지 않으면 브라우저에 로그인 메뉴가 남는다(2026-12-15 사용자 시험).
  revalidatePath("/", "layout");
  redirect("/");
}
