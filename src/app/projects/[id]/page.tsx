// 프로젝트 상세(RFP 3.2.1, 3.4.2): 정보, 지원자 수, 상태, 하단 추천 프로젝트.
// 외부에는 모집 단계만 보이고, 거래 단계 이름은 등록한 의뢰인에게만 보인다(RFP 3.2.3).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DEAL_LABEL, PROJECT_COLUMNS, formatBudget, formatDate, isEditableStatus, isUuid, type ProjectRow } from "@/lib/projects";
import { APPLICATION_STATUS_LABEL, type ApplicationStatus } from "@/lib/applications";
import { recommendProjects } from "@/lib/project-query";
import { PhaseBadge, ProjectCard } from "@/components/project-card";
import { buttonVariants } from "@/components/ui/button";
import { DeleteProjectButton } from "./delete-button";
import { toggleBookmark } from "@/app/actions/bookmark";

// 탭 제목에 프로젝트 제목을 쓴다. 삭제되었거나 볼 수 없는 프로젝트는 기본 제목.
export async function generateMetadata(props: PageProps<"/projects/[id]">) {
  const { id } = await props.params;
  if (!isUuid(id)) return { title: "프로젝트 | 워크브릿지" };
  const supabase = await createClient();
  const { data } = await supabase.from("project_list").select("title, deleted_at").eq("id", id).maybeSingle();
  return { title: `${data && !data.deleted_at ? data.title : "프로젝트"} | 워크브릿지` };
}

const NOTICE: Record<string, string> = {
  created: "프로젝트를 등록했습니다.",
  updated: "프로젝트를 고쳤습니다.",
};
const ERROR: Record<string, string> = {
  forbidden: "본인이 등록한 프로젝트만 삭제할 수 있습니다.",
  locked: "계약이 시작된 프로젝트는 삭제할 수 없습니다.",
};

async function Recommendations({ base }: { base: ProjectRow }) {
  const rows = await recommendProjects(base);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="rec" className="flex flex-col gap-3">
      <h2 id="rec" className="text-lg font-semibold">비슷한 프로젝트</h2>
      <ul className="flex flex-col gap-3">{rows.map((p) => <ProjectCard key={p.id} p={p} />)}</ul>
    </section>
  );
}

// 지원 영역(RFP 3.2.4): 비로그인과 프리랜서에게 "지원하기", 이미 지원한 프리랜서에게 "내 지원서 보기".
// 의뢰인(남의 프로젝트)에게는 보이지 않는다. 로그인, 역할, 프로필 확인은 지원 화면이 한다.
async function ApplyArea({ p, userId }: { p: ProjectRow; userId: string | null }) {
  type Mine = { id: string; status: ApplicationStatus };
  let mine: Mine | null = null;
  if (userId) {
    const supabase = await createClient();
    const [{ data: me }, { data: app }] = await Promise.all([
      supabase.from("profiles").select("role").eq("id", userId).maybeSingle(),
      supabase.from("applications").select("id, status").eq("project_id", p.id).eq("freelancer_id", userId).maybeSingle(),
    ]);
    if (me?.role === "client") return null;
    mine = app as Mine | null;
  }
  if (mine) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-4 text-sm">
        <span>지원 상태: <strong>{APPLICATION_STATUS_LABEL[mine.status]}</strong></span>
        <Link href={`/me/applications#application-${mine.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>내 지원서 보기</Link>
      </div>
    );
  }
  if (p.phase === "upcoming") {
    return <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">모집 시작일({formatDate(p.recruit_start_at)})부터 지원할 수 있습니다.</p>;
  }
  if (p.phase !== "open") return null;
  return <Link href={`/projects/${p.id}/apply`} className={buttonVariants({ size: "lg" })}>지원하기</Link>;
}

// 북마크 토글(RFP 3.4.1). 비로그인은 로그인 뒤 이 상세로 돌아온다.
async function BookmarkToggle({ projectId, userId }: { projectId: string; userId: string | null }) {
  const cls = buttonVariants({ variant: "outline", size: "sm" });
  if (!userId) {
    return <Link href={`/login?next=${encodeURIComponent(`/projects/${projectId}`)}`} className={cls}>북마크</Link>;
  }
  const supabase = await createClient();
  const { data } = await supabase.from("bookmarks").select("project_id").eq("user_id", userId).eq("project_id", projectId).maybeSingle();
  const on = !!data;
  return (
    <form action={toggleBookmark}>
      <input type="hidden" name="project_id" value={projectId} />
      <input type="hidden" name="next" value={`/projects/${projectId}`} />
      <button type="submit" className={cls} aria-pressed={on}>{on ? "북마크 해제" : "북마크"}</button>
    </form>
  );
}

async function Detail({ params, searchParams }: {
  params: PageProps<"/projects/[id]">["params"];
  searchParams: PageProps<"/projects/[id]">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [{ data }, user] = await Promise.all([
    supabase.from("project_list").select(PROJECT_COLUMNS).eq("id", id).maybeSingle(),
    getUser(),
  ]);
  const p = data as ProjectRow | null;
  if (!p) notFound();
  const isOwner = user?.id === p.client_id;
  if (p.deleted_at) {
    // 삭제된 프로젝트는 등록한 의뢰인만 이 화면까지 온다(RLS). 내용은 보이지 않는다.
    return <p role="status" className="rounded-lg border border-border p-4 text-sm">삭제된 프로젝트입니다.</p>;
  }
  const notice = typeof sp.created === "string" ? NOTICE.created : typeof sp.updated === "string" ? NOTICE.updated : null;
  const error = typeof sp.error === "string" ? ERROR[sp.error] : undefined;
  const deal = isOwner ? DEAL_LABEL[p.status] : undefined;
  const editable = isOwner && isEditableStatus(p.status);

  return (
    <>
      {notice && <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">{notice}</p>}
      {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <article className="flex flex-col gap-5">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <PhaseBadge phase={p.phase} />
            {deal && <span className="rounded-md border border-border px-2 py-0.5 text-xs">거래 단계: {deal}</span>}
            <span>{p.category}</span>
          </div>
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-2xl font-bold">{p.title}</h1>
            <BookmarkToggle projectId={p.id} userId={user?.id ?? null} />
          </div>
          <p className="text-sm text-muted-foreground">의뢰인 <Link href={`/users/${p.client_id}`} className="hover:underline">{p.client_name || "이름 없음"}</Link></p>
        </header>
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border p-4 text-sm sm:grid-cols-4">
          <div><dt className="text-muted-foreground">예산</dt><dd className="font-medium">{formatBudget(p.budget_min, p.budget_max)}</dd></div>
          <div><dt className="text-muted-foreground">예상 기간</dt><dd className="font-medium">{p.duration_days}일</dd></div>
          <div><dt className="text-muted-foreground">모집 기간</dt><dd className="font-medium">{formatDate(p.recruit_start_at)} ~ {formatDate(p.recruit_end_at)}</dd></div>
          <div><dt className="text-muted-foreground">지원자</dt><dd className="font-medium" data-testid="applicant-count">{p.applicant_count ?? 0}명</dd></div>
        </dl>
        <section aria-labelledby="desc" className="flex flex-col gap-2">
          <h2 id="desc" className="text-lg font-semibold">설명</h2>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{p.description}</p>
        </section>
        <section aria-labelledby="skills" className="flex flex-col gap-2">
          <h2 id="skills" className="text-lg font-semibold">필요한 기술</h2>
          <ul className="flex flex-wrap gap-1">{p.skills.map((s) => <li key={s} className="rounded-md bg-muted px-2 py-0.5 text-sm">{s}</li>)}</ul>
        </section>
        {!isOwner && <ApplyArea p={p} userId={user?.id ?? null} />}
        {isOwner && (
          <div className="flex flex-wrap gap-2">
            <Link href={`/me/projects/${p.id}`} className={buttonVariants({ size: "sm" })}>지원자 관리</Link>
            {editable && <Link href={`/projects/${p.id}/edit`} className={buttonVariants({ variant: "outline", size: "sm" })}>수정</Link>}
            <Link href={`/projects/${p.id}/estimate`} className={buttonVariants({ variant: "outline", size: "sm" })}>AI 단가 분석</Link>
            {editable && <DeleteProjectButton id={p.id} />}
          </div>
        )}
      </article>
      <Suspense fallback={null}>
        <Recommendations base={p} />
      </Suspense>
    </>
  );
}

export default function ProjectDetailPage(props: PageProps<"/projects/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
      <Link href="/projects" className="text-sm text-muted-foreground hover:text-foreground">← 프로젝트 찾기</Link>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <Detail params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
