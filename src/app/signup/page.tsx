import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { SignupForm } from "./signup-form";

export const metadata = { title: "회원가입 | 워크브릿지" };

async function SignupBody({ searchParams }: { searchParams: PageProps<"/signup">["searchParams"] }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : null);
  if (await getUser()) redirect(next);
  return <SignupForm next={next} />;
}

export default function SignupPage(props: PageProps<"/signup">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-bold">회원가입</h1>
      <p className="text-sm text-muted-foreground">Google 계정으로도 가입할 수 있습니다. 로그인 화면의 &ldquo;Google로 계속하기&rdquo;를 누르세요.</p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <SignupBody searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
