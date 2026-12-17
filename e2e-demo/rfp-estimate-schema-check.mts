// RFP 답변 "AI 응답 구조 검증" 칸에 붙일 실제 실행 결과(2026-12-17).
// 앱의 실제 검증 코드(src/lib/estimate.ts의 EstimateResult)를 그대로 불러와, 정상 응답과 틀린 응답을 넣고 결과를 출력한다.
// 앱은 모델 응답을 이 스키마의 parse로 검사하고(src/app/actions/estimate.ts), 실패하면 저장하지 않는다.
// 실행: node e2e-demo/rfp-estimate-schema-check.mts
import { EstimateResult } from "../src/lib/estimate.ts";

const ok = {
  summary: "외주 매칭 웹 서비스의 로그인과 프로젝트 등록",
  items: [{ name: "로그인", description: "이메일과 Google 로그인", amount: 800000, reason: "16시간 x 시간당 5만 원" }],
};
const cases: [string, unknown][] = [
  ["정상 응답", ok],
  ["items 빠짐", { summary: ok.summary }],
  ["금액이 문자열", { ...ok, items: [{ ...ok.items[0], amount: "80만 원" }] }],
  ["금액이 정수 아님", { ...ok, items: [{ ...ok.items[0], amount: 800000.5 }] }],
  ["금액이 1만 원 미만", { ...ok, items: [{ ...ok.items[0], amount: 5000 }] }],
  ["단가 근거 빠짐", { ...ok, items: [{ name: "로그인", description: "이메일 로그인", amount: 800000 }] }],
  ["기능 목록이 빈 배열", { ...ok, items: [] }],
];
for (const [label, input] of cases) {
  const r = EstimateResult.safeParse(input);
  const why = r.success ? "" : r.error.issues.map((i) => `${i.path.join(".") || "(전체)"}: ${i.code}`).join(", ");
  console.log(`${r.success ? "통과" : "거부"} | ${label}${why ? " | " + why : ""}`);
}
