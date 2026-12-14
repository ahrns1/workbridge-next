// AI 단가 분석의 응답 구조(RFP 3.5.1, 3.5.2). 모델 응답과 저장 직전 값을 이 스키마로 두 번 검사한다.
// 총액은 모델 값을 믿지 않고 기능별 단가의 합으로 서버가 계산한다.
import { z } from "zod";

export const EstimateItem = z.object({
  name: z.string().min(1).max(60).describe("단위 기능 이름"),
  description: z.string().min(1).max(300).describe("그 기능이 하는 일"),
  amount: z.number().int().min(10_000).max(100_000_000).describe("그 기능의 단가(원, 정수)"),
  reason: z.string().min(1).max(300).describe("단가 근거: 예상 작업 시간과 시간당 단가, 난이도"),
});

export const EstimateResult = z.object({
  summary: z.string().min(1).max(500).describe("프로젝트 범위 요약과 견적 전제"),
  items: z.array(EstimateItem).min(1).max(20).describe("단위 기능 목록"),
});

export type EstimateItem = z.infer<typeof EstimateItem>;
export type EstimateResult = z.infer<typeof EstimateResult>;

export function totalOf(items: EstimateItem[]): number {
  return items.reduce((n, i) => n + i.amount, 0);
}

// 예산 반영: 총액의 90%~110%를 만 원 단위로 반올림한 범위.
export function budgetRange(total: number): { min: number; max: number } {
  const manwon = (won: number) => Math.max(1, Math.round(won / 10_000));
  return { min: manwon(total * 0.9), max: manwon(total * 1.1) };
}
