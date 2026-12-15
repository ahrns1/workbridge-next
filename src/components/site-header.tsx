// 로그인 상태에 따라 메뉴를 나눈다(RFP 7.3). 세션을 읽는 메뉴만 Suspense 안에서 그린다.
import { Suspense } from "react";
import Link from "next/link";
import { getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";
import { buttonVariants } from "@/components/ui/button";
import { SignOutButton } from "@/components/sign-out-button";

const link = "text-sm text-muted-foreground hover:text-foreground";

async function HeaderMenu() {
  const user = await getUser();
  if (!user) {
    return (
      <nav className="flex items-center gap-3" aria-label="계정">
        <Link className={buttonVariants({ variant: "ghost", size: "sm" })} href="/login">로그인</Link>
        <Link className={buttonVariants({ size: "sm" })} href="/signup">회원가입</Link>
      </nav>
    );
  }
  const supabase = await createClient();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  const unread = count ?? 0;
  return (
    <nav className="flex items-center gap-4 overflow-x-auto overflow-y-hidden whitespace-nowrap [scrollbar-width:none]" aria-label="내 메뉴">
      {me?.role === "client" && <Link className={link} href="/projects/new">프로젝트 등록</Link>}
      {me?.role === "client" && <Link className={link} href="/me/projects">내 프로젝트</Link>}
      {me?.role === "freelancer" && <Link className={link} href="/me/applications">내 지원 현황</Link>}
      <Link className={link} href="/me/contracts">내 계약</Link>
      <Link className={link} href="/me/payments">결제 내역</Link>
      <Link className={link} href="/me/bookmarks">북마크</Link>
      <Link className={link} href="/notifications" aria-label={unread ? `알림, 읽지 않음 ${unread}개` : "알림"}>
        알림{unread > 0 && <span className="ml-1 rounded-full bg-destructive px-1.5 text-xs text-white">{unread}</span>}
      </Link>
      <Link className={link} href="/me/profile">내 프로필</Link>
      <form action={signOut}>
        <SignOutButton />
      </form>
    </nav>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="font-bold">워크브릿지</Link>
          <Link className={link} href="/projects">프로젝트 찾기</Link>
        </div>
        <Suspense fallback={<span className="h-8 w-24" aria-hidden />}>
          <HeaderMenu />
        </Suspense>
      </div>
    </header>
  );
}
