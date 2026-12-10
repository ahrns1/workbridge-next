import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser, getProfile } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { chooseRole } from "@/app/actions/profile";
import { Button } from "@/components/ui/button";

export const metadata = { title: "역할 선택 | 워크브릿지" };

async function RoleBody({ searchParams }: { searchParams: PageProps<"/onboarding/role">["searchParams"] }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : null);
  const user = await requireUser(`/onboarding/role?next=${encodeURIComponent(next)}`);
  const profile = await getProfile(user.id);
  if (profile?.role) redirect(next);
  return (
    <form action={chooseRole} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="next" value={next} />
      <Button type="submit" name="role" value="client" variant="outline" className="h-auto flex-col items-start gap-1 whitespace-normal p-5 text-left">
        <span className="text-base font-semibold">의뢰인</span>
        <span className="text-sm font-normal text-muted-foreground">프로젝트를 등록하고 프리랜서를 고릅니다.</span>
      </Button>
      <Button type="submit" name="role" value="freelancer" variant="outline" className="h-auto flex-col items-start gap-1 whitespace-normal p-5 text-left">
        <span className="text-base font-semibold">프리랜서</span>
        <span className="text-sm font-normal text-muted-foreground">프로젝트를 찾아 지원하고 일합니다.</span>
      </Button>
      {sp.error && <p role="alert" className="text-sm text-destructive sm:col-span-2">역할을 저장하지 못했습니다. 다시 골라 주세요.</p>}
    </form>
  );
}

export default function RolePage(props: PageProps<"/onboarding/role">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-bold">역할 선택</h1>
      <p className="text-sm text-muted-foreground">역할은 한 번 정하면 바꿀 수 없습니다.</p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <RoleBody searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
