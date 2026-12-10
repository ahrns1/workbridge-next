// 임시 첫 화면(D1 M0 확인용). 홈 화면은 M2에서 만든다.
// Next.js 16(cacheComponents): 쿠키처럼 요청마다 다른 값은 Suspense 안에서 읽는다.
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

async function SessionBadge() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = (data?.claims?.email as string | undefined) ?? null;
  return <Badge variant="secondary" data-testid="session-badge">{email ? `로그인: ${email}` : "로그인 전"}</Badge>;
}

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-6 py-16">
      <h1 className="text-3xl font-bold text-foreground">워크브릿지</h1>
      <p className="text-muted-foreground">의뢰인과 프리랜서를 안전하게 연결하는 외주 매칭 플랫폼</p>
      <div className="flex items-center gap-2">
        <Suspense fallback={<Badge variant="outline">확인 중</Badge>}>
          <SessionBadge />
        </Suspense>
      </div>
      <div><Button>프로젝트 찾기</Button></div>
    </main>
  );
}
