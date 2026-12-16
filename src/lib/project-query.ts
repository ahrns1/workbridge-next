// 프로젝트 목록 조회(RFP 3.2.2). 서버에서만 쓴다. 읽기는 뷰 project_list를 통해 RLS가 그대로 걸린다.
import "server-only";
import { createClient } from "@/lib/supabase/server";
import { MANWON, PAGE_SIZE, PROJECT_COLUMNS, type ProjectQuery, type ProjectRow, endOfDayKst } from "@/lib/projects";

export async function searchProjects(q: ProjectQuery): Promise<{ rows: ProjectRow[]; total: number; error: boolean }> {
  const supabase = await createClient();
  // 목록에는 삭제된 프로젝트를 넣지 않는다(본인 것도).
  let query = supabase.from("project_list").select(PROJECT_COLUMNS, { count: "exact" }).is("deleted_at", null);
  if (q.q) query = query.or(`title.ilike.*${q.q}*,description.ilike.*${q.q}*`);
  if (q.category) query = query.eq("category", q.category);
  if (q.skills.length) query = query.overlaps("skills", q.skills);
  // 예산 범위: 프로젝트의 예산 구간이 고른 구간과 겹치면 보인다.
  if (q.budgetMin !== null) query = query.gte("budget_max", q.budgetMin * MANWON);
  if (q.budgetMax !== null) query = query.lte("budget_min", q.budgetMax * MANWON);
  if (q.deadline) query = query.lte("recruit_end_at", endOfDayKst(q.deadline)!);
  if (q.phase) query = query.eq("phase", q.phase);
  if (q.sort === "deadline") {
    // 마감임박순은 아직 마감되지 않은 것만, 마감이 가까운 순서로 보인다.
    // 모집 마감 필터를 함께 고르면 마감 건이 모두 사라지므로, 그때는 마감일 순서로만 늘어놓는다.
    if (q.phase !== "closed") query = query.neq("phase", "closed");
    query = query.order("recruit_end_at", { ascending: true });
  } else if (q.sort === "budget") {
    query = query.order("budget_max", { ascending: false }).order("budget_min", { ascending: false });
  }
  query = query.order("created_at", { ascending: false }).order("id");
  const from = (q.page - 1) * PAGE_SIZE;
  const { data, count, error } = await query.range(from, from + PAGE_SIZE - 1);
  // 결과보다 큰 쪽 번호는 PostgREST가 범위 오류(PGRST103, 416)를 돌려준다. 오류가 아니라 빈 쪽으로 본다.
  // 전체 개수는 1쪽 조회로 다시 받아 쪽 번호 목록이 그대로 보이게 한다.
  if (error && (error.code === "PGRST103" || (error as { status?: number }).status === 416) && q.page > 1) {
    const first = await searchProjects({ ...q, page: 1 });
    return { rows: [], total: first.total, error: first.error };
  }
  return { rows: (data as ProjectRow[] | null) ?? [], total: count ?? 0, error: !!error };
}

// 상세 하단 추천(RFP 3.4.2): 모집 중인 다른 프로젝트 가운데 같은 카테고리와 겹치는 기술이 많은 순서로 3개.
export async function recommendProjects(base: ProjectRow): Promise<ProjectRow[]> {
  const supabase = await createClient();
  const common = () => supabase.from("project_list").select(PROJECT_COLUMNS).is("deleted_at", null)
    .eq("phase", "open").neq("id", base.id).order("created_at", { ascending: false }).limit(12);
  const [byCategory, bySkill] = await Promise.all([
    common().eq("category", base.category),
    base.skills.length ? common().overlaps("skills", base.skills) : Promise.resolve({ data: [] }),
  ]);
  const seen = new Map<string, ProjectRow>();
  for (const r of [...((byCategory.data as ProjectRow[] | null) ?? []), ...((bySkill.data as ProjectRow[] | null) ?? [])]) seen.set(r.id, r);
  const score = (r: ProjectRow) => (r.category === base.category ? 2 : 0) + r.skills.filter((s) => base.skills.includes(s)).length;
  return [...seen.values()].sort((a, b) => score(b) - score(a) || b.created_at.localeCompare(a.created_at)).slice(0, 3);
}
