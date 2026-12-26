// 로그인 상태에 따라 메뉴를 나눈다(RFP 7.3). 세션을 읽는 메뉴만 Suspense 안에서 그린다.
import { Suspense } from "react";
import Link from "next/link";
import { getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";
import { Bell, Menu } from "lucide-react";
import { MenuDetails } from "@/components/menu-details";
import { buttonVariants } from "@/components/ui/button";
import { SignOutButton } from "@/components/sign-out-button";

// 하이파이 원본의 머리글 링크: 높이 48, 글자 16.
const link = "inline-flex min-h-12 min-w-12 items-center gap-1 rounded-lg px-2 whitespace-nowrap hover:text-primary focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-ring";
const wide = "hidden items-center gap-2 lg:flex";
const panel = "absolute right-0 z-20 mt-2 flex w-56 flex-col rounded-xl border border-border bg-background p-2 shadow-md";

function MenuButton() {
  return <summary className={`${link} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}><Menu aria-hidden className="size-4" />메뉴</summary>;
}

async function HeaderMenu() {
  const user = await getUser();
  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <nav className={wide} aria-label="계정">
          <Link className={buttonVariants({ variant: "ghost" })} href="/login">로그인</Link>
          <Link className={buttonVariants()} href="/signup">회원가입</Link>
        </nav>
        <Link className={buttonVariants({ size: "sm", className: "lg:hidden" })} href="/signup">회원가입</Link>
        <MenuDetails className="relative lg:hidden">
          <MenuButton />
          <nav className={panel} aria-label="메뉴(좁은 화면)">
            <Link className={link} href="/projects">프로젝트 찾기</Link>
            <Link className={link} href="/login">로그인</Link>
          </nav>
        </MenuDetails>
      </div>
    );
  }
  const supabase = await createClient();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  const unread = count ?? 0;
  const bell = (
    <Link key="noti" className={link} href="/notifications" aria-label={unread ? `알림, 읽지 않음 ${unread}개` : "알림"}>
      <Bell aria-hidden className="size-4" />알림{unread > 0 && <span className="rounded-full bg-destructive px-1.5 text-xs text-white">{unread}</span>}
    </Link>
  );
  // 메뉴 항목은 한 번만 정의하고, 넓은 화면(lg 이상)은 가로 줄, 좁은 화면은 "메뉴" 버튼 아래 세로 목록으로 보인다.
  // 알림은 좁은 화면에서도 머리글에 바로 보인다(하이파이 원본).
  // 북마크는 프리랜서 기능이다(RFP 3.4.1). 의뢰인 메뉴에는 넣지 않는다.
  const items = (narrow: boolean) => [
    me?.role === "client" && <Link key="new" className={link} href="/projects/new">프로젝트 등록</Link>,
    me?.role === "client" && <Link key="mine" className={link} href="/me/projects">내 프로젝트</Link>,
    me?.role === "freelancer" && <Link key="apps" className={link} href="/me/applications">내 지원 현황</Link>,
    <Link key="contracts" className={link} href="/me/contracts">내 계약</Link>,
    <Link key="payments" className={link} href="/me/payments">결제 내역</Link>,
    me?.role === "freelancer" && <Link key="bookmarks" className={link} href="/me/bookmarks">북마크</Link>,
    !narrow && bell,
    <Link key="profile" className={link} href="/me/profile">내 프로필</Link>,
    <form key="out" action={signOut} className={narrow ? "p-2" : undefined}><SignOutButton /></form>,
  ];
  return (
    <>
      <nav className={wide} aria-label="내 메뉴">
        {items(false)}
      </nav>
      <div className="flex items-center gap-2 lg:hidden">
        {bell}
        <MenuDetails className="relative">
          <MenuButton />
          <nav className={panel} aria-label="내 메뉴(좁은 화면)">
            <Link className={link} href="/projects">프로젝트 찾기</Link>
            {items(true)}
          </nav>
        </MenuDetails>
      </div>
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="h-16 border-b border-border">
      <div className="mx-auto flex h-full w-full max-w-[1168px] items-center justify-between px-4 md:px-6">
        <div className="flex shrink-0 items-center gap-6">
          <Link href="/" className="t-h3 shrink-0 whitespace-nowrap text-primary">워크브릿지</Link>
          <Link className={`${link} max-lg:hidden`} href="/projects">프로젝트 찾기</Link>
        </div>
        <Suspense fallback={<span className="h-12 w-24" aria-hidden />}>
          <HeaderMenu />
        </Suspense>
      </div>
    </header>
  );
}
