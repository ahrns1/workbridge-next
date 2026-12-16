// 없는 주소(12, 13번 피드백): Next.js 기본 404 대신 한국어 안내와 갈 곳을 보인다. 앱 색을 그대로 써서 기기 다크 설정에 영향받지 않는다.
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "페이지를 찾을 수 없습니다 | 워크브릿지" };

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center gap-4 px-6 py-20 text-center">
      <p className="text-sm font-medium text-muted-foreground">404</p>
      <h1 className="text-2xl font-bold">페이지를 찾을 수 없습니다</h1>
      <p className="text-sm text-muted-foreground">주소가 바뀌었거나 삭제된 페이지입니다.</p>
      <div className="flex gap-2">
        <Link href="/projects" className={buttonVariants()}>프로젝트 찾기</Link>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>홈으로</Link>
      </div>
    </main>
  );
}
