// OAuth(Google)와 가입 확인 메일이 돌아오는 곳. code를 세션으로 바꾸고 원래 가려던 곳으로 보낸다.
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { pathAfterLogin } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      return NextResponse.redirect(new URL(await pathAfterLogin(data.user.id, next), origin));
    }
  }
  const reason = searchParams.get("error_description") ? "provider" : "callback";
  return NextResponse.redirect(new URL(`/login?error=${reason}&next=${encodeURIComponent(next)}`, origin));
}
