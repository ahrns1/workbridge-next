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
      <nav className="flex items-center gap-3 max-[359px]:gap-1" aria-label="계정">
        <Link className={buttonVariants({ variant: "ghost", size: "sm", className: "max-[359px]:px-1.5 lg:px-5" })} href="/login">로그인</Link>
        <Link className={buttonVariants({ size: "sm", className: "max-[359px]:px-1.5 lg:px-5" })} href="/signup">회원가입</Link>
      </nav>
    );
  }
  const supabase = await createClient();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  const unread = count ?? 0;
  // 메뉴 항목은 한 번만 정의하고, 넓은 화면은 가로 줄, 좁은 화면(md 미만)은 "메뉴" 버튼 아래 세로 목록으로 보인다.
  // 북마크는 프리랜서 기능이다(RFP 3.4.1). 의뢰인 메뉴에는 넣지 않는다.
  const items = (cls: string) => [
    me?.role === "client" && <Link key="new" className={cls} href="/projects/new">프로젝트 등록</Link>,
    me?.role === "client" && <Link key="mine" className={cls} href="/me/projects">내 프로젝트</Link>,
    me?.role === "freelancer" && <Link key="apps" className={cls} href="/me/applications">내 지원 현황</Link>,
    <Link key="contracts" className={cls} href="/me/contracts">내 계약</Link>,
    <Link key="payments" className={cls} href="/me/payments">결제 내역</Link>,
    me?.role === "freelancer" && <Link key="bookmarks" className={cls} href="/me/bookmarks">북마크</Link>,
    <Link key="noti" className={cls} href="/notifications" aria-label={unread ? `알림, 읽지 않음 ${unread}개` : "알림"}>
      알림{unread > 0 && <span className="ml-1 rounded-full bg-destructive px-1.5 text-xs text-white">{unread}</span>}
    </Link>,
    <Link key="profile" className={cls} href="/me/profile">내 프로필</Link>,
    <form key="out" action={signOut}><SignOutButton /></form>,
  ];
  return (
    <>
      <nav className="hidden items-center gap-4 whitespace-nowrap md:flex" aria-label="내 메뉴">
        {items(link)}
      </nav>
      <details className="relative md:hidden">
        <summary className={`${buttonVariants({ variant: "outline", size: "sm" })} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          메뉴{unread > 0 && <span className="ml-1 rounded-full bg-destructive px-1.5 text-xs text-white">{unread}</span>}
        </summary>
        <nav className="absolute right-0 z-20 mt-2 flex w-48 flex-col gap-3 rounded-lg border border-border bg-background p-4 shadow-md" aria-label="내 메뉴(좁은 화면)">
          {items(link)}
        </nav>
      </details>
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-6">
        <div className="flex shrink-0 items-center gap-4 whitespace-nowrap sm:gap-6">
          <Link href="/" className="shrink-0 whitespace-nowrap font-bold">워크브릿지</Link>
          <Link className={link} href="/projects">프로젝트 찾기</Link>
        </div>
        <Suspense fallback={<span className="h-12 w-24" aria-hidden />}>
          <HeaderMenu />
        </Suspense>
      </div>
    </header>
  );
}
