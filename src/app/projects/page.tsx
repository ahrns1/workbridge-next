// 프로젝트 탐색(RFP 3.2.2): 키워드 검색, 필터 5종(카테고리, 예산 범위, 기술 스택, 마감일, 모집 상태),
// 정렬 3종(최신순, 마감임박순, 예산 높은순), 페이지당 10개 번호형. 검색 조건은 주소에 남아 공유와 뒤로 가기가 된다.
import { Suspense } from "react";
import Link from "next/link";
import { CATEGORIES, SKILL_OPTIONS } from "@/lib/options";
import { PAGE_SIZE, PHASE_LABEL, SORTS, parseProjectQuery, queryToSearch, type ProjectQuery, type SortKey } from "@/lib/projects";
import { searchProjects } from "@/lib/project-query";
import { ProjectCard } from "@/components/project-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import { SortSelect } from "./sort-select";

export const metadata = { title: "프로젝트 찾기 | 워크브릿지" };

function Filters({ q }: { q: ProjectQuery }) {
  const active = [q.category, q.skills.length, q.budgetMin, q.budgetMax, q.deadline, q.phase].filter((v) => v !== "" && v !== null && v !== 0).length;
  return (
    // key: 주소의 조건이 바뀌면 칸을 새로 그린다. 없으면 "모두 지우기" 뒤에도 고른 값이 남는다.
    <form key={queryToSearch(q, { page: 1 })} action="/projects" method="get" role="search" className="flex flex-col gap-6 lg:contents">
      <div className="flex max-w-[739px] flex-col gap-2 lg:col-span-12">
        <Label htmlFor="q">검색어</Label>
        <div className="flex flex-col gap-2 md:flex-row">
          <Input id="q" name="q" defaultValue={q.q} placeholder="제목이나 설명으로 찾기" maxLength={50} />
          <Button type="submit">검색</Button>
        </div>
      </div>
      {q.sort !== "latest" && <input type="hidden" name="sort" value={q.sort} />}
      <details open={active > 0} className="filters lg:col-span-3">
        <summary className={buttonVariants({ variant: "outline", className: "cursor-pointer list-none [&::-webkit-details-marker]:hidden" })}>필터 설정{active > 0 ? ` (${active}개 적용)` : ""}</summary>
        <h2 className="t-h3 max-lg:hidden">필터</h2>
        <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-1">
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
            <div className="flex items-center gap-2 lg:flex-col lg:items-stretch">
              <MoneyInput name="budget_min" min={0} step={1} defaultValue={q.budgetMin ?? ""} aria-label="예산 최소 (만 원)" placeholder="최소" />
              <span aria-hidden className="lg:hidden">~</span>
              <MoneyInput name="budget_max" min={0} step={1} defaultValue={q.budgetMax ?? ""} aria-label="예산 최대 (만 원)" placeholder="최대" />
            </div>
          </fieldset>
          <div className="flex flex-col gap-2">
            <Label htmlFor="deadline">이 날까지 마감</Label>
            <Input id="deadline" name="deadline" type="date" defaultValue={q.deadline} />
          </div>
          <fieldset className="flex flex-col gap-2 sm:col-span-2 lg:col-span-1">
            <legend className="mb-2 text-base font-semibold">기술 스택 (하나라도 맞으면 보입니다)</legend>
            <div className="flex flex-wrap gap-2">
              {SKILL_OPTIONS.map((s) => (
                <label key={s} className="pick">
                  <input type="checkbox" name="skill" value={s} defaultChecked={q.skills.includes(s)} />
                  {s}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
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
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-start">
      {sp.deleted && <p role="status" className="lg:col-span-12 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">프로젝트를 삭제했습니다.</p>}
      <Filters q={q} />
      <div className="flex min-w-0 flex-col gap-6 lg:col-span-9">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold" aria-live="polite">{error ? "목록을 불러오지 못했습니다." : `${total.toLocaleString("ko-KR")}개`}</p>
        <div className="w-44">
          <SortSelect value={q.sort} options={(Object.keys(SORTS) as SortKey[]).map((k) => ({ value: k, label: SORTS[k], href: `/projects${queryToSearch(q, { sort: k, page: 1 })}` }))} />
        </div>
      </div>
      {q.sort === "deadline" && q.phase !== "closed" && <p className="help">마감임박순은 아직 마감되지 않은 프로젝트만 보입니다.</p>}
      {rows.length === 0 && !error ? (
        <div className="panel border-dashed text-center text-sm text-muted-foreground">
          조건에 맞는 프로젝트가 없습니다. 필터를 줄여 보세요.
        </div>
      ) : (
        <ul className="cards">{rows.map((p) => <ProjectCard key={p.id} p={p} />)}</ul>
      )}
      <Pagination q={q} total={total} />
      </div>
    </div>
  );
}

export default function ProjectsPage(props: PageProps<"/projects">) {
  return (
    <main className="page max-w-[1168px]">
      <div className="flex items-center justify-between gap-2">
        <h1 className="t-h1">프로젝트 찾기</h1>
        <Link href="/projects/new" className={buttonVariants()}>프로젝트 등록</Link>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
