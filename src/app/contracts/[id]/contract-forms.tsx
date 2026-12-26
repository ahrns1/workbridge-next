"use client";
// 계약 화면의 폼: 합의 금액 제시, 되돌릴 수 없는 동작의 확인 버튼, 리뷰 작성.
import { useActionState } from "react";
import { proposeAmount, submitReview } from "@/app/actions/contract";
import type { FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { REVIEW_CONTENT_MAX } from "@/lib/contracts";
import { submitKeepingInputs } from "@/lib/keep-form";

export function ProposeForm({ contractId, amountManwon, days, again }: { contractId: string; amountManwon: number; days: number; again: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(proposeAmount, {});
  return (
    <form onSubmit={submitKeepingInputs(action)} className="flex flex-col gap-3">
      <input type="hidden" name="contract_id" value={contractId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="amount">합의 금액(만 원)</Label>
          <Input id="amount" name="amount" type="number" min={1} max={100000} step={1} defaultValue={amountManwon} required inputMode="numeric" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="days">작업 기간(일)</Label>
          <Input id="days" name="days" type="number" min={1} max={365} step={1} defaultValue={days} required inputMode="numeric" />
        </div>
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} aria-busy={pending}>{again ? "금액 다시 제시" : "이 금액으로 제시"}</Button>
    </form>
  );
}

// 숨은 칸과 확인 문구가 있는 버튼 폼. 서버 액션과 DB 함수가 다시 검사한다.
export function ConfirmButton({ action, fields, label, confirm, variant = "default" }: {
  action: (fd: FormData) => Promise<void>;
  fields: Record<string, string>;
  label: string;
  confirm: string;
  variant?: "default" | "outline" | "destructive";
}) {
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(confirm)) e.preventDefault(); }}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Button type="submit" variant={variant}>{label}</Button>
    </form>
  );
}

export function ReviewForm({ contractId, tags, targetName }: { contractId: string; tags: readonly string[]; targetName: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitReview, {});
  return (
    <form onSubmit={submitKeepingInputs(action)} className="flex flex-col gap-4">
      <input type="hidden" name="contract_id" value={contractId} />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-base font-semibold">{targetName} 님은 어땠나요? 별점</legend>
        <div className="flex gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex cursor-pointer items-center gap-1 rounded-md border border-border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
              <input type="radio" name="rating" value={n} required className="sr-only" defaultChecked={n === 5} />
              {n}점
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-base font-semibold">태그(최대 5개)</legend>
        <div className="flex flex-wrap gap-2">
          {tags.map((t) => (
            <label key={t} className="flex cursor-pointer items-center gap-1 rounded-full border border-border px-3 py-1 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
              <input type="checkbox" name="tags" value={t} className="sr-only" />
              {t}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="content">리뷰 내용</Label>
        <Textarea id="content" name="content" required maxLength={REVIEW_CONTENT_MAX} rows={4} placeholder="함께 일한 경험을 적어 주세요." />
      </div>
      <p className="text-xs text-muted-foreground">리뷰는 한 번만 남길 수 있고, 남긴 뒤에는 고칠 수 없습니다. 상대의 공개 프로필에 보입니다.</p>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} aria-busy={pending}>리뷰 남기기</Button>
    </form>
  );
}
