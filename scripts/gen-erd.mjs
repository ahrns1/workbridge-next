// ERD 문서 생성기. DB에서 읽은 열과 키(JSON)로 docs/ERD.md를 만든다.
// 사용: npx supabase db query --remote --yes -f scripts/erd-query.sql -o json > /tmp/erd.json
//       node scripts/gen-erd.mjs /tmp/erd.json docs/ERD.md
// 손으로 쓴 부분은 이 파일의 TABLE_NOTE와 COLUMN_NOTE뿐이다. 열 목록과 관계는 DB가 정본이다.
import { readFileSync, writeFileSync } from "node:fs";

const [, , input, output] = process.argv;
const rows = JSON.parse(readFileSync(input, "utf8")).rows;

const ORDER = ["profiles", "projects", "applications", "contracts", "payments", "reviews", "notifications", "bookmarks", "ai_estimates"];

const TABLE_NOTE = {
  profiles: "회원 프로필. auth.users와 1:1이고 가입 때 트리거가 만든다. 역할(의뢰인, 프리랜서)은 한 번만 정한다.",
  projects: "의뢰인이 등록한 프로젝트. 모집 단계와 거래 단계를 status 하나로 관리한다. 소프트 삭제(deleted_at).",
  applications: "프리랜서의 지원서. 프로젝트마다 한 사람 한 번.",
  contracts: "수락한 지원 하나에 계약 하나. 합의 금액, 양측 서명, 납품, 완료를 기록한다.",
  payments: "토스 테스트 결제와 에스크로. 승인 뒤 held, 완료 승인 때 수수료 10%를 빼고 released.",
  reviews: "완료된 계약의 당사자가 상대에게 남기는 리뷰. 계약마다 한 사람 한 번, 수정 없음.",
  notifications: "받는 사람 본인만 읽는 알림. 서버 함수만 만든다.",
  bookmarks: "사용자와 프로젝트 쌍마다 하나.",
  ai_estimates: "AI 단가 분석 결과. 구조 검증을 통과한 결과만 저장한다.",
};

const COLUMN_NOTE = {
  "profiles.role": "client(의뢰인), freelancer(프리랜서), 선택 전 null",
  "profiles.email": "브라우저 권한으로 읽을 수 없다",
  "profiles.portfolio_images": "portfolios 버킷 공개 주소, 본인 폴더만, 최대 6개",
  "projects.status": "recruiting, closed, contract_pending, in_progress, completed, cancelled",
  "projects.budget_min": "원 단위",
  "projects.recruit_end_at": "마감일 23:59:59(한국 시각)",
  "projects.deleted_at": "소프트 삭제 시각",
  "applications.status": "pending, accepted, rejected, auto_rejected, deadline_rejected",
  "applications.proposed_amount": "원 단위",
  "contracts.status": "amount_proposed, amount_declined, awaiting_signature, awaiting_payment, in_progress, delivery_requested, completed, cancelled",
  "contracts.agreed_amount": "의뢰인이 제시한 합의 금액(원)",
  "payments.order_id": "토스 주문 번호, 유일",
  "payments.status": "ready, done, failed, cancelled",
  "payments.escrow_status": "none, held, released, refunded",
  "payments.fee_amount": "수수료(결제 금액의 10%)",
  "payments.payout_amount": "프리랜서 지급액(결제 금액 - 수수료)",
  "reviews.rating": "1~5",
  "reviews.tags": "역할별 태그 목록에서 고른다",
  "notifications.type": "알림 종류",
  "notifications.link": "누르면 갈 사이트 안 경로",
  "notifications.read_at": "읽은 시각, 브라우저는 이 열만 바꾼다",
  "notifications.contract_id": "계약 단계 알림의 계약",
  "ai_estimates.model": "분석에 쓴 AI 모델 이름",
  "ai_estimates.summary": "범위 요약과 견적 전제",
  "ai_estimates.items": "기능별 이름, 설명, 단가, 근거(JSON 배열)",
  "ai_estimates.total_amount": "기능별 단가의 합(원)",
};

const ONE_TO_ONE = new Set(["contracts.application_id"]);

const cols = {};
const keys = {};
for (const r of rows) {
  if (r.kind === "col") (cols[r.table_name] ??= []).push(r);
  else (keys[r.table_name] ??= []).push(r);
}
const tables = ORDER.filter((t) => cols[t]);

function keyMark(t, c) {
  const k = (keys[t] ?? []).filter((x) => x.column_name === c).map((x) => x.constraint_type);
  const out = [];
  if (k.includes("PRIMARY KEY")) out.push("PK");
  if (k.includes("FOREIGN KEY")) out.push("FK");
  if (k.includes("UNIQUE")) out.push("UK");
  return out;
}

function fkTarget(t, c) {
  const k = (keys[t] ?? []).find((x) => x.column_name === c && x.constraint_type === "FOREIGN KEY");
  if (!k) return null;
  return k.ref_table ? k.ref_table.replace(/^public\./, "") : "auth.users";
}

const lines = [];
lines.push("# 워크브릿지 ERD");
lines.push("");
lines.push("- 이 문서는 `scripts/gen-erd.mjs`가 Supabase DB의 실제 열과 키를 읽어 만든다. 손으로 고치지 않는다.");
lines.push("- 그림 파일: `docs/team1_ERD_v1.0.png`. 원본: 이 문서의 mermaid 블록(GitHub에서 그림으로 보인다).");
lines.push("- 권한(RLS)과 상태 전환은 `supabase/README.md`에 있다. 표를 만드는 SQL은 `supabase/migrations/`에 있다.");
lines.push("");
lines.push("## 관계도");
lines.push("");
lines.push("```mermaid");
lines.push("erDiagram");
for (const t of tables) {
  lines.push(`  ${t} {`);
  for (const c of cols[t]) {
    const mark = keyMark(t, c.column_name);
    const type = c.type.replace(/^_/, "").replace(/[^a-z0-9]/gi, "") + (c.type.startsWith("_") ? "_array" : "");
    lines.push(`    ${type} ${c.column_name}${mark.length ? " " + mark.join(",") : ""}`);
  }
  lines.push("  }");
}
const seen = new Set();
for (const t of tables) {
  for (const k of keys[t] ?? []) {
    if (k.constraint_type !== "FOREIGN KEY" || !k.ref_table) continue;
    const ref = k.ref_table.replace(/^public\./, "");
    if (!tables.includes(ref)) continue;
    const id = `${ref}-${t}-${k.column_name}`;
    if (seen.has(id)) continue;
    seen.add(id);
    // 단일 열 유일 제약이 걸린 외래 키만 1:1이다(복합 유일 제약은 1:N).
    const unique = ONE_TO_ONE.has(`${t}.${k.column_name}`);
    lines.push(`  ${ref} ||--${unique ? "o|" : "o{"} ${t} : "${k.column_name}"`);
  }
}
lines.push("```");
lines.push("");
lines.push("`profiles.id`는 Supabase Auth의 `auth.users.id`를 가리킨다(1:1, 계정을 지우면 함께 지운다).");
lines.push("");
lines.push("## 표별 열");
for (const t of tables) {
  lines.push("");
  lines.push(`### ${t}`);
  lines.push("");
  lines.push(TABLE_NOTE[t] ?? "");
  lines.push("");
  lines.push("| 열 | 형식 | 비어도 됨 | 기본값 | 키 | 설명 |");
  lines.push("|---|---|---|---|---|---|");
  for (const c of cols[t]) {
    const mark = keyMark(t, c.column_name);
    const fk = fkTarget(t, c.column_name);
    const keyText = [...mark.filter((m) => m !== "FK"), fk ? `FK → ${fk}` : null].filter(Boolean).join(", ");
    const type = c.type.startsWith("_") ? `${c.type.slice(1)}[]` : c.type;
    const def = c.column_default ? "`" + c.column_default.replace(/\|/g, "\\|") + "`" : "";
    lines.push(`| ${c.column_name} | ${type} | ${c.is_nullable === "YES" ? "예" : "아니요"} | ${def} | ${keyText} | ${COLUMN_NOTE[`${t}.${c.column_name}`] ?? ""} |`);
  }
}
lines.push("");
writeFileSync(output, lines.join("\n"));
console.log(`tables=${tables.length} columns=${tables.reduce((n, t) => n + cols[t].length, 0)}`);
