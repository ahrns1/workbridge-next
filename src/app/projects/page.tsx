// 프로젝트 탐색(RFP 3.2.2): 키워드 검색, 필터 5종(카테고리, 예산 범위, 기술 스택, 마감일, 모집 상태),
// 정렬 3종(최신순, 마감임박순, 예산 높은순), 페이지당 10개 번호형. 검색 조건은 주소에 남아 공유와 뒤로 가기가 된다.
import { Suspense } from "react";
import Link from "next/link";
import { CATEGORIES, SKILL_OPTIONS } from "@/lib/options";
import { PAGE_SIZE, PHASE_LABEL, SORTS, parseProjectQuery, queryToSearch, type ProjectQuery, type SortKey } from "@/lib/projects";
import { searchProjects } from "@/lib/project-query";
import { ProjectCard } from "@/components/project-card";
import { ChevronDown } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const metadata = { title: "프로젝트 찾기 | 워크브릿지" };

const select = "h-12 w-full appearance-none rounded-lg border border-input bg-background pr-12 pl-4 text-base leading-6 focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring";

// 선택칸: 원본처럼 오른쪽 여백 48 안에 화살표를 둔다.
function Select({ children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className="relative">
      <select className={select} {...props}>{children}</select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

function Filters({ q }: { q: ProjectQuery }) {
  const active = [q.category, q.skills.length, q.budgetMin, q.budgetMax, q.deadline, q.phase].filter((v) => v !== "" && v !== null && v !== 0).length;
  return (
    <form action="/projects" method="get" role="search" className="flex flex-col gap-4 rounded-xl border border-border p-4">
      <div className="flex gap-2">
        <Label htmlFor="q" className="sr-only">검색어</Label>
        <Input id="q" name="q" defaultValue={q.q} placeholder="제목이나 설명으로 찾기" maxLength={50} />
        <Button type="submit">검색</Button>
      </div>
      {q.sort !== "latest" && <input type="hidden" name="sort" value={q.sort} />}
      <details open={active > 0}>
        <summary className="cursor-pointer text-sm font-medium">필터{active > 0 ? ` (${active}개 적용)` : ""}</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="category">카테고리</Label>
            <Select id="category" name="category" defaultValue={q.category}>
              <option value="">전체</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="phase">모집 상태</Label>
            <Select id="phase" name="phase" defaultValue={q.phase}>
              <option value="">전체</option>
              {(["open", "upcoming", "closed"] as const).map((p) => <option key={p} value={p}>{PHASE_LABEL[p]}</option>)}
            </Select>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-base font-semibold">예산 범위 (만 원)</legend>
            <div className="flex items-center gap-2">
              <Input name="budget_min" type="number" min={0} step={1} defaultValue={q.budgetMin ?? ""} aria-label="예산 최소 (만 원)" placeholder="최소" />
              <span aria-hidden>~</span>
              <Input name="budget_max" type="number" min={0} step={1} defaultValue={q.budgetMax ?? ""} aria-label="예산 최대 (만 원)" placeholder="최대" />
            </div>
          </fieldset>
          <div className="flex flex-col gap-2">
            <Label htmlFor="deadline">이 날까지 마감</Label>
            <Input id="deadline" name="deadline" type="date" defaultValue={q.deadline} />
          </div>
          <fieldset className="flex flex-col gap-2 sm:col-span-2">
            <legend className="mb-2 text-base font-semibold">기술 스택 (하나라도 맞으면 보입니다)</legend>
            <div className="flex flex-wrap gap-2">
              {SKILL_OPTIONS.map((s) => (
                <label key={s} className="flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-xs has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                  <input type="checkbox" name="skill" value={s} defaultChecked={q.skills.includes(s)} />
                  {s}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="mt-4 flex gap-2">
          <Button type="submit">필터 적용</Button>
          <Link href="/projects" className={buttonVariants({ variant: "ghost" })}>모두 지우기</Link>
        </div>
      </details>
    </form>
  );
}

function Pagination({ q, total }: { q: ProjectQuery; total: number }) {
  const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (last === 1) return null;
  const start = Math.max(1, Math.min(q.page - 2, last - 4));
  const pages = Array.from({ length: Math.min(5, last) }, (_, i) => start + i);
  const cls = (on: boolean) => buttonVariants({ variant: on ? "default" : "outline", size: "sm" });
  return (
    <nav aria-label="페이지" className="flex flex-wrap justify-center gap-1">
      {q.page > 1 && <Link className={cls(false)} href={`/projects${queryToSearch(q, { page: q.page - 1 })}`}>이전</Link>}
      {pages.map((n) => (
        <Link key={n} className={cls(n === q.page)} aria-current={n === q.page ? "page" : undefined} href={`/projects${queryToSearch(q, { page: n })}`}>{n}</Link>
      ))}
      {q.page < last && <Link className={cls(false)} href={`/projects${queryToSearch(q, { page: q.page + 1 })}`}>다음</Link>}
    </nav>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/projects">["searchParams"] }) {
  const sp = await searchParams;
  const q = parseProjectQuery(sp);
  const { rows, total, error } = await searchProjects(q);
  return (
    <>
      {sp.deleted && <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">프로젝트를 삭제했습니다.</p>}
      <Filters q={q} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" aria-live="polite">{error ? "목록을 불러오지 못했습니다." : `${total.toLocaleString("ko-KR")}개`}</p>
        <nav aria-label="정렬" className="flex gap-1">
          {(Object.keys(SORTS) as SortKey[]).map((k) => (
            <Link key={k} href={`/projects${queryToSearch(q, { sort: k, page: 1 })}`} aria-current={q.sort === k ? "true" : undefined}
              className={buttonVariants({ variant: q.sort === k ? "secondary" : "ghost", size: "sm" })}>{SORTS[k]}</Link>
          ))}
        </nav>
      </div>
      {q.sort === "deadline" && q.phase !== "closed" && <p className="text-xs text-muted-foreground">마감임박순은 아직 마감되지 않은 프로젝트만 보입니다.</p>}
      {rows.length === 0 && !error ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          조건에 맞는 프로젝트가 없습니다. 필터를 줄여 보세요.
        </div>
      ) : (
        <ul className="flex flex-col gap-3">{rows.map((p) => <ProjectCard key={p.id} p={p} />)}</ul>
      )}
      <Pagination q={q} total={total} />
    </>
  );
}

export default function ProjectsPage(props: PageProps<"/projects">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">프로젝트 찾기</h1>
        <Link href="/projects/new" className={buttonVariants()}>프로젝트 등록</Link>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
