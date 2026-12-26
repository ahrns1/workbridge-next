"use client";
// AI 단가 분석 요청 버튼. 분석은 서버에서 최대 3분 걸릴 수 있어 진행 중 표시를 한다.
import { useActionState } from "react";
import { runEstimate } from "@/app/actions/estimate";
import type { FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";

export function EstimateForm({ projectId, again }: { projectId: string; again: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(runEstimate, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="project_id" value={projectId} />
      <Button type="submit" disabled={pending} aria-busy={pending} className="self-start">
        {pending ? "분석 중(최대 3분)" : again ? "다시 분석하기" : "AI로 단가 분석하기"}
      </Button>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    </form>
  );
}
