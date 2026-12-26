// 목록, 홈, 추천에서 같이 쓰는 프로젝트 카드. 외부에는 모집 단계 이름만 보인다(RFP 3.2.3).
import Link from "next/link";
import { CircleDot, CircleMinus, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PHASE_LABEL, formatBudget, formatDate, type ProjectRow } from "@/lib/projects";

export function PhaseBadge({ phase }: { phase: ProjectRow["phase"] }) {
  const variant = phase === "open" ? "default" : phase === "upcoming" ? "secondary" : "outline";
  const Icon = phase === "open" ? CircleDot : phase === "upcoming" ? Clock : CircleMinus;
  return <Badge variant={variant}><Icon aria-hidden />{PHASE_LABEL[phase]}</Badge>;
}

export function ProjectCard({ p }: { p: ProjectRow }) {
  return (
    <li className="panel transition-colors hover:border-primary/50">
      <Link href={`/projects/${p.id}`} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <PhaseBadge phase={p.phase} />
          <span>{p.category}</span>
          <span aria-hidden>·</span>
          <span>지원자 {p.applicant_count ?? 0}명</span>
        </div>
        <h3 className="t-h3 line-clamp-2">{p.title}</h3>
        <p className="line-clamp-2 text-sm text-muted-foreground">{p.description}</p>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div className="flex gap-1"><dt className="text-muted-foreground">예산</dt><dd>{formatBudget(p.budget_min, p.budget_max)}</dd></div>
          <div className="flex gap-1"><dt className="text-muted-foreground">기간</dt><dd>{p.duration_days}일</dd></div>
          <div className="flex gap-1"><dt className="text-muted-foreground">마감</dt><dd>{formatDate(p.recruit_end_at)}</dd></div>
        </dl>
        <ul className="flex flex-wrap gap-2" aria-label="필요한 기술">
          {p.skills.slice(0, 6).map((s) => <li key={s} className="tag">{s}</li>)}
          {p.skills.length > 6 && <li className="px-1 text-xs text-muted-foreground">외 {p.skills.length - 6}개</li>}
        </ul>
      </Link>
    </li>
  );
}

// HOME의 넓은 카드(하이파이 원본 lcard). 1024 이상은 오른쪽 칸에 마감일과 지원자를 둔다.
export function WideProjectCard({ p }: { p: ProjectRow }) {
  return (
    <li>
      <Link href={`/projects/${p.id}`} className="grid gap-3 rounded-xl border-2 border-input p-4 transition-colors hover:border-primary focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring md:p-6 lg:grid-cols-[3fr_1fr] lg:gap-6">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2"><PhaseBadge phase={p.phase} /><span className="tag">{p.category}</span></div>
          <h2 className="line-clamp-2 text-xl leading-7 font-bold md:text-2xl md:leading-[34px]">{p.title}</h2>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <span><span className="text-muted-foreground">예산</span> <span className="font-semibold">{formatBudget(p.budget_min, p.budget_max)}</span></span>
            <span><span className="text-muted-foreground">기간</span> {p.duration_days}일</span>
          </p>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-border pt-3 text-muted-foreground lg:flex-col lg:justify-center lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          <p>모집 마감 <span className="t-h3 text-foreground lg:block">{formatDate(p.recruit_end_at)}</span></p>
          <p>지원자 {p.applicant_count ?? 0}명</p>
        </div>
      </Link>
    </li>
  );
}
