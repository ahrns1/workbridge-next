// 프로젝트 목록과 상세에서 같이 쓰는 형식, 표시 이름, 날짜 계산. 서버와 브라우저 어디서나 쓴다.
import { CATEGORIES, SKILL_OPTIONS } from "@/lib/options";

export type Phase = "upcoming" | "open" | "closed";
export type ProjectStatus = "recruiting" | "closed" | "contract_pending" | "in_progress" | "completed" | "cancelled";

// DB 뷰 public.project_list의 한 행. phase는 DB가 현재 시각으로 계산한다.
export type ProjectRow = {
  id: string;
  client_id: string;
  title: string;
  description: string;
  category: string;
  skills: string[];
  budget_min: number;
  budget_max: number;
  duration_days: number;
  recruit_start_at: string;
  recruit_end_at: string;
  status: ProjectStatus;
  created_at: string;
  deleted_at: string | null;
  phase: Phase;
  applicant_count: number | null;
  client_name: string | null;
};

export const PROJECT_COLUMNS =
  "id, client_id, title, description, category, skills, budget_min, budget_max, duration_days, recruit_start_at, recruit_end_at, status, created_at, deleted_at, phase, applicant_count, client_name";

// 외부 목록에는 모집 단계만 보인다. 거래 단계(계약 대기 이후)와 취소는 DB에서 closed(모집 마감)로 온다(RFP 3.2.3).
export const PHASE_LABEL: Record<Phase, string> = { upcoming: "모집 예정", open: "모집 중", closed: "모집 마감" };

// 당사자에게만 보이는 거래 단계 이름.
export const DEAL_LABEL: Partial<Record<ProjectStatus, string>> = {
  contract_pending: "계약 대기",
  in_progress: "작업 중",
  completed: "완료",
  cancelled: "취소",
};

// 수정과 삭제는 계약 전(모집 단계)에만 한다. DB 트리거도 같은 규칙으로 막는다.
export function isEditableStatus(status: ProjectStatus): boolean {
  return status === "recruiting" || status === "closed";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 주소와 폼에서 받은 id가 uuid 형식인지 본다. 틀린 값은 DB에 보내지 않는다.
export function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}

export const PAGE_SIZE = 10;
export const MANWON = 10_000;
export const BUDGET_MAX_MANWON = 200_000; // 20억 원. DB integer 범위 안.

export const SORTS = { latest: "최신순", deadline: "마감임박순", budget: "예산 높은순" } as const;
export type SortKey = keyof typeof SORTS;

export function formatManwon(won: number): string {
  return `${Math.round(won / MANWON).toLocaleString("ko-KR")}만 원`;
}

export function formatBudget(min: number, max: number): string {
  return min === max ? formatManwon(min) : `${formatManwon(min)} ~ ${formatManwon(max)}`;
}

const KST = "Asia/Seoul";

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("ko-KR", { timeZone: KST, year: "numeric", month: "long", day: "numeric" });
}

// 날짜 입력칸 값(YYYY-MM-DD)으로 바꾼다. 한국 시간 기준이다.
export function toDateInput(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: KST, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function todayKst(): string {
  return toDateInput(new Date().toISOString());
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// 모집 시작일은 그날 0시, 마감일은 그날 23:59:59(한국 시간)로 저장한다.
// 없는 날짜(2026-02-30 등)는 Date가 다음 달로 넘기므로, 바꾼 뒤 같은 날짜로 돌아오는지 확인한다.
function kstInstant(date: string, time: string): string | null {
  if (!DATE_RE.test(date)) return null;
  const ms = Date.parse(`${date}T${time}+09:00`);
  if (Number.isNaN(ms)) return null;
  const iso = new Date(ms).toISOString();
  return toDateInput(iso) === date ? iso : null;
}

export function startOfDayKst(date: string): string | null {
  return kstInstant(date, "00:00:00");
}

export function endOfDayKst(date: string): string | null {
  return kstInstant(date, "23:59:59");
}

// 탐색 화면의 검색 조건. 주소(searchParams)에서 읽고, 틀린 값은 버린다.
export type ProjectQuery = {
  q: string;
  category: string;
  skills: string[];
  budgetMin: number | null; // 만 원
  budgetMax: number | null; // 만 원
  deadline: string; // YYYY-MM-DD, 이 날까지 마감
  phase: Phase | "";
  sort: SortKey;
  page: number;
};

type Params = Record<string, string | string[] | undefined>;

function one(sp: Params, key: string): string {
  const v = sp[key];
  return (Array.isArray(v) ? v[0] : v ?? "").trim();
}

function manwon(raw: string): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= BUDGET_MAX_MANWON ? n : null;
}

// PostgREST 필터 문자열의 구조를 만드는 글자(쉼표, 괄호, 별표, 따옴표, 백슬래시)와 LIKE 와일드카드를 뺀다.
// 점은 남긴다(값 자리의 점은 구조를 만들지 않는다. "Next.js" 검색).
export function cleanKeyword(raw: string): string {
  return raw.replace(/[,()%_*\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 50);
}

export function parseProjectQuery(sp: Params): ProjectQuery {
  const category = one(sp, "category");
  const phase = one(sp, "phase");
  const sort = one(sp, "sort");
  const deadline = one(sp, "deadline");
  const rawSkills = sp.skill === undefined ? [] : Array.isArray(sp.skill) ? sp.skill : [sp.skill];
  const page = Number(one(sp, "page"));
  return {
    q: cleanKeyword(one(sp, "q")),
    category: (CATEGORIES as readonly string[]).includes(category) ? category : "",
    skills: rawSkills.filter((s) => (SKILL_OPTIONS as readonly string[]).includes(s)).slice(0, 10),
    budgetMin: manwon(one(sp, "budget_min")),
    budgetMax: manwon(one(sp, "budget_max")),
    deadline: startOfDayKst(deadline) ? deadline : "",
    phase: phase === "upcoming" || phase === "open" || phase === "closed" ? phase : "",
    sort: sort in SORTS ? (sort as SortKey) : "latest",
    page: Number.isInteger(page) && page >= 1 && page <= 1000 ? page : 1,
  };
}

// 검색 조건을 주소로 되돌린다. 페이지 이동 링크와 정렬 링크에 쓴다.
export function queryToSearch(q: ProjectQuery, patch: Partial<ProjectQuery> = {}): string {
  const v = { ...q, ...patch };
  const s = new URLSearchParams();
  if (v.q) s.set("q", v.q);
  if (v.category) s.set("category", v.category);
  for (const k of v.skills) s.append("skill", k);
  if (v.budgetMin !== null) s.set("budget_min", String(v.budgetMin));
  if (v.budgetMax !== null) s.set("budget_max", String(v.budgetMax));
  if (v.deadline) s.set("deadline", v.deadline);
  if (v.phase) s.set("phase", v.phase);
  if (v.sort !== "latest") s.set("sort", v.sort);
  if (v.page > 1) s.set("page", String(v.page));
  const str = s.toString();
  return str ? `?${str}` : "";
}
