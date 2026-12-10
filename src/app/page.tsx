// 홈: 진입 경로 두 개(메인 검색창, 카테고리 버튼)와 지금 모집 중인 프로젝트(RFP 3.2.2).
// 세 번째 진입 경로는 헤더의 "프로젝트 찾기"다.
import { Suspense } from "react";
import Link from "next/link";
import { CATEGORIES } from "@/lib/options";
import { parseProjectQuery } from "@/lib/projects";
import { searchProjects } from "@/lib/project-query";
import { ProjectCard } from "@/components/project-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

async function OpenProjects() {
  const { rows, total } = await searchProjects({ ...parseProjectQuery({}), phase: "open" });
  if (rows.length === 0) {
    return <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">지금 모집 중인 프로젝트가 없습니다.</p>;
  }
  return (
    <>
      <ul className="flex flex-col gap-3">{rows.slice(0, 5).map((p) => <ProjectCard key={p.id} p={p} />)}</ul>
      {total > 5 && <Link href="/projects?phase=open" className={buttonVariants({ variant: "outline" })}>모집 중인 프로젝트 {total}개 모두 보기</Link>}
    </>
  );
}

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <form action="/projects" method="get" role="search" className="flex gap-2">
        <label htmlFor="home-q" className="sr-only">프로젝트 검색</label>
        <Input id="home-q" name="q" placeholder="찾는 일 (예: 로고, 랜딩 페이지)" maxLength={50} className="h-11" />
        <Button type="submit" className="h-11">검색</Button>
      </form>
      <nav aria-label="카테고리" className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <Link key={c} href={`/projects?category=${encodeURIComponent(c)}`} className={buttonVariants({ variant: "outline", size: "sm" })}>{c}</Link>
        ))}
      </nav>
      <section aria-labelledby="open" className="flex flex-col gap-3">
        <h2 id="open" className="text-lg font-semibold">지금 모집 중</h2>
        <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
          <OpenProjects />
        </Suspense>
      </section>
    </main>
  );
}
