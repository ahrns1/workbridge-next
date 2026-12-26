"use client";
// 지원서 폼(RFP 3.2.4): 자기소개, 예상 단가, 예상 기간. 검사는 서버와 DB가 다시 한다.
import { useActionState } from "react";
import { applyToProject } from "@/app/actions/application";
import type { FormState } from "@/app/actions/auth";
import { COVER_LETTER_MAX } from "@/lib/applications";
import { BUDGET_MAX_MANWON } from "@/lib/projects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function ApplyForm({ projectId }: { projectId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(applyToProject, {});
  return (
    <form action={action} className="flex flex-col gap-6">
      <div className="panel flex flex-col gap-6">
      <input type="hidden" name="project_id" value={projectId} />
      {state.error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{state.error}</p>}
      <div className="flex flex-col gap-2">
        <Label htmlFor="cover_letter">자기소개</Label>
        <Textarea id="cover_letter" name="cover_letter" rows={8} maxLength={COVER_LETTER_MAX} required
          placeholder="비슷한 작업 경험, 진행 방식, 일정 계획을 적어 주세요." />
        <p className="help">{COVER_LETTER_MAX.toLocaleString("ko-KR")}자까지 적을 수 있습니다.</p>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="proposed_amount">예상 단가(만 원)</Label>
          <MoneyInput id="proposed_amount" name="proposed_amount" min={1} max={BUDGET_MAX_MANWON} step={1} required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="proposed_days">예상 기간(일)</Label>
          <Input id="proposed_days" name="proposed_days" type="number" inputMode="numeric" min={1} max={365} step={1} required />
        </div>
      </div>
      <p className="help">제출한 지원서는 고치거나 다시 보낼 수 없습니다. 한 프로젝트에 한 번만 지원할 수 있습니다.</p>
      </div>
      <div className="mbar md:flex-col">
        <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? "보내는 중" : "지원서 제출"}</Button>
      </div>
    </form>
  );
}
