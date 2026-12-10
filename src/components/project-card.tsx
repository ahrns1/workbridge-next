// 목록, 홈, 추천에서 같이 쓰는 프로젝트 카드. 외부에는 모집 단계 이름만 보인다(RFP 3.2.3).
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PHASE_LABEL, formatBudget, formatDate, type ProjectRow } from "@/lib/projects";

export function PhaseBadge({ phase }: { phase: ProjectRow["phase"] }) {
  const variant = phase === "open" ? "default" : phase === "upcoming" ? "secondary" : "outline";
  return <Badge variant={variant}>{PHASE_LABEL[phase]}</Badge>;
}

export function ProjectCard({ p }: { p: ProjectRow }) {
  return (
    <li className="rounded-xl border border-border p-4 transition-colors hover:border-primary/50">
      <Link href={`/projects/${p.id}`} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <PhaseBadge phase={p.phase} />
          <span>{p.category}</span>
          <span aria-hidden>·</span>
          <span>지원자 {p.applicant_count ?? 0}명</span>
        </div>
        <h3 className="text-base font-semibold">{p.title}</h3>
        <p className="line-clamp-2 text-sm text-muted-foreground">{p.description}</p>
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <div className="flex gap-1"><dt className="text-muted-foreground">예산</dt><dd>{formatBudget(p.budget_min, p.budget_max)}</dd></div>
          <div className="flex gap-1"><dt className="text-muted-foreground">기간</dt><dd>{p.duration_days}일</dd></div>
          <div className="flex gap-1"><dt className="text-muted-foreground">마감</dt><dd>{formatDate(p.recruit_end_at)}</dd></div>
        </dl>
        <ul className="flex flex-wrap gap-1" aria-label="필요한 기술">
          {p.skills.slice(0, 6).map((s) => <li key={s} className="rounded-md bg-muted px-2 py-0.5 text-xs">{s}</li>)}
          {p.skills.length > 6 && <li className="px-1 text-xs text-muted-foreground">외 {p.skills.length - 6}개</li>}
        </ul>
      </Link>
    </li>
  );
}
