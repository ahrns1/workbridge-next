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
