import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser, getProfile } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { ProfileForm } from "./profile-form";

export const metadata = { title: "내 프로필 | 워크브릿지" };

async function ProfileBody({ searchParams }: { searchParams: PageProps<"/me/profile">["searchParams"] }) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? safeNext(sp.next) : "";
  const self = `/me/profile${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  const user = await requireUser(self);
  const profile = await getProfile(user.id);
  if (!profile?.role) redirect(`/onboarding/role?next=${encodeURIComponent(next || "/me/profile")}`);
  const guide = sp.already ? "역할이 이미 정해져 있습니다. 역할은 바꿀 수 없습니다."
    : sp.required ? "이 작업을 하려면 프로필의 필수 항목을 먼저 채워 주세요. 저장하면 하던 작업으로 돌아갑니다."
    : sp.first ? "프로필을 채우면 프로젝트 등록과 지원을 바로 할 수 있습니다." : null;
  return (
    <>
      <p className="text-sm text-muted-foreground">역할: {profile.role === "client" ? "의뢰인" : "프리랜서"}</p>
      {guide && <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">{guide}</p>}
      <ProfileForm profile={profile} email={user.email} next={next} />
    </>
  );
}

export default function MyProfilePage(props: PageProps<"/me/profile">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-12">
      <h1 className="text-2xl font-bold">내 프로필</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <ProfileBody searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
