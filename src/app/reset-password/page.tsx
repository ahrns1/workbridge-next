import { Suspense } from "react";
import Link from "next/link";
import { isRecoverySession } from "@/lib/auth";
import { buttonVariants } from "@/components/ui/button";
import { ResetForm } from "./reset-form";

export const metadata = { title: "새 비밀번호 설정 | 워크브릿지" };

async function Body({ searchParams }: { searchParams: PageProps<"/reset-password">["searchParams"] }) {
  const sp = await searchParams;
  if (await isRecoverySession()) return <ResetForm />;
  if (sp.done) {
    return (
      <div className="panel flex flex-col gap-3">
        <div role="status" className="notice"><p className="font-semibold">비밀번호를 바꿨습니다. 새 비밀번호로 로그인해 주세요.</p></div>
        <Link className={buttonVariants()} href="/login">로그인</Link>
      </div>
    );
  }
  return (
    <div className="panel flex flex-col gap-3">
      <div role="status" className="notice bg-status-attention-bg">
        <p>재설정 링크가 만료되었거나 이미 사용한 링크입니다. 메일을 요청한 브라우저가 아닌 곳에서 열어도 이 안내가 나옵니다. 비밀번호 찾기를 다시 해 주세요.</p>
      </div>
      <Link className={buttonVariants()} href="/forgot-password">비밀번호 찾기 다시 하기</Link>
    </div>
  );
}

export default function ResetPasswordPage(props: PageProps<"/reset-password">) {
  return (
    <main className="page">
      <h1 className="t-h1">새 비밀번호 설정</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <Body searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
