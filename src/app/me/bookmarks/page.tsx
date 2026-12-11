// 내 북마크(RFP 3.4.1): 저장한 프로젝트를 모아 본다. 카드를 누르면 상세로 가고, 상세에서 지원한다.
// 북마크는 RLS로 본인 것만 읽힌다. 삭제된 프로젝트는 목록 뷰에서 빠진다.
import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PROJECT_COLUMNS, type ProjectRow } from "@/lib/projects";
import { ProjectCard } from "@/components/project-card";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "내 북마크 | 워크브릿지" };

async function BookmarkList() {
  const user = await requireUser("/me/bookmarks");
  const supabase = await createClient();
  const { data: marks, error } = await supabase.from("bookmarks").select("project_id, created_at")
    .eq("user_id", user.id).order("created_at", { ascending: false });
  const ids = (marks ?? []).map((m) => m.project_id as string);
  let rows: ProjectRow[] = [];
  if (ids.length) {
    const { data } = await supabase.from("project_list").select(PROJECT_COLUMNS).in("id", ids).is("deleted_at", null);
    const byId = new Map(((data as ProjectRow[] | null) ?? []).map((p) => [p.id, p]));
    rows = ids.map((id) => byId.get(id)).filter((p): p is ProjectRow => !!p);
  }
  return (
    <>
      {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">북마크를 불러오지 못했습니다.</p>}
      <p aria-live="polite" className="text-sm text-muted-foreground">북마크 {rows.length}개</p>
      {rows.length === 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border p-6 text-sm">
          <p>저장한 프로젝트가 없습니다. 프로젝트 상세에서 북마크 버튼을 누르면 여기에 모입니다.</p>
          <Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/projects">프로젝트 찾기</Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">{rows.map((p) => <ProjectCard key={p.id} p={p} />)}</ul>
      )}
    </>
  );
}

export default function MyBookmarksPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold">내 북마크</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <BookmarkList />
      </Suspense>
    </main>
  );
}
