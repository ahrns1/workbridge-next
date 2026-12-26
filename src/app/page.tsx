// 홈: 진입 경로 두 개(메인 검색창, 카테고리 버튼)와 지금 모집 중인 프로젝트(RFP 3.2.2).
// 세 번째 진입 경로는 헤더의 "프로젝트 찾기"다.
import { Suspense } from "react";
import Link from "next/link";
import { CATEGORIES } from "@/lib/options";
import { parseProjectQuery } from "@/lib/projects";
import { searchProjects } from "@/lib/project-query";
import { WideProjectCard } from "@/components/project-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

async function OpenProjects() {
  const { rows, total } = await searchProjects({ ...parseProjectQuery({}), phase: "open" });
  if (rows.length === 0) {
    return <p className="panel border-dashed text-center text-sm text-muted-foreground">지금 모집 중인 프로젝트가 없습니다.</p>;
  }
  return (
    <>
      <ul className="cards">{rows.slice(0, 5).map((p) => <WideProjectCard key={p.id} p={p} />)}</ul>
      {total > 5 && <Link href="/projects?phase=open" className={buttonVariants({ variant: "outline", className: "md:self-center" })}>모집 중인 프로젝트 {total}개 모두 보기</Link>}
    </>
  );
}

export default function Home() {
  return (
    <main className="page max-w-[1168px]">
      <form action="/projects" method="get" role="search" className="flex max-w-[739px] gap-2">
        <label htmlFor="home-q" className="sr-only">프로젝트 검색</label>
        <Input id="home-q" name="q" placeholder="찾는 일 (예: 로고, 랜딩 페이지)" maxLength={50} />
        <Button type="submit">검색</Button>
      </form>
      <nav aria-label="카테고리" className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <Link key={c} href={`/projects?category=${encodeURIComponent(c)}`} className={buttonVariants({ variant: "outline", size: "sm" })}>{c}</Link>
        ))}
      </nav>
      <section aria-labelledby="open" className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <h1 id="open" className="t-h1">모집 중 프로젝트</h1>
          <Link href="/projects/new" className={buttonVariants()}>프로젝트 등록</Link>
        </div>
        <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
          <OpenProjects />
        </Suspense>
      </section>
    </main>
  );
}
