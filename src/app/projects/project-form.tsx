"use client";
// 3단계 등록 퍼널(RFP 3.2.1): 1 기본 정보, 2 일정과 예산, 3 기술 스택. 수정 화면도 같은 폼을 쓴다.
// 세 단계 입력은 한 form 안에 있고, 보이지 않는 단계도 값을 보낸다. 검사는 서버가 다시 한다.
import { useActionState, useRef, useState } from "react";
import { createProject, updateProject, type ProjectFormState } from "@/app/actions/project";
import { CATEGORIES, SKILL_OPTIONS } from "@/lib/options";
import { BUDGET_MAX_MANWON } from "@/lib/projects";
import { submitKeepingInputs } from "@/lib/keep-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type ProjectFormValues = {
  id?: string;
  title: string;
  description: string;
  category: string;
  skills: string[];
  budget_min: string; // 만 원
  budget_max: string;
  duration_days: string;
  recruit_start: string; // YYYY-MM-DD
  recruit_end: string;
};

const STEPS = ["기본 정보", "일정과 예산", "기술 스택"] as const;
const chip = "flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10";

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ProjectForm({ mode, initial, today, scheduleLocked }: {
  mode: "create" | "edit";
  initial: ProjectFormValues;
  today: string;
  scheduleLocked: boolean;
}) {
  const [state, action, pending] = useActionState<ProjectFormState, FormData>(mode === "create" ? createProject : updateProject, {});
  const [step, setStep] = useState(1);
  const formRef = useRef<HTMLFormElement>(null);
  const customSkills = initial.skills.filter((s) => !(SKILL_OPTIONS as readonly string[]).includes(s));

  // 서버가 틀린 단계를 알려 주면 그 단계를 연다(새 응답이 올 때 한 번).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.step) setStep(state.step);
  }

  // 다음 단계로 가기 전에 지금 단계의 입력칸만 브라우저 검사를 한다.
  function goNext() {
    const section = formRef.current?.querySelector<HTMLElement>(`[data-step="${step}"]`);
    const inputs = section ? Array.from(section.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")) : [];
    for (const el of inputs) {
      if (!el.checkValidity()) {
        el.reportValidity();
        return;
      }
    }
    setStep((s) => Math.min(3, s + 1));
  }

  return (
    <form ref={formRef} onSubmit={submitKeepingInputs(action)} className="flex flex-col gap-6">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <ol className="flex gap-2 text-sm" aria-label="등록 단계">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={step === i + 1 ? "step" : undefined}
            className={`flex-1 rounded-lg border px-3 py-2 ${step === i + 1 ? "border-primary bg-primary/10 font-medium" : "border-border text-muted-foreground"}`}>
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      {state.error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{state.error}</p>}

      <section data-step="1" hidden={step !== 1} className="flex flex-col gap-5">
        <Field id="title" label="제목 (필수)">
          <Input id="title" name="title" defaultValue={initial.title} maxLength={100} required />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">카테고리 (필수)</legend>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => (
              <label key={c} className={chip}>
                <input type="radio" name="category" value={c} defaultChecked={initial.category === c} required />
                {c}
              </label>
            ))}
          </div>
        </fieldset>
        <Field id="description" label="설명 (필수)" hint="하는 일, 결과물, 참고 자료를 적어 주세요. 5000자까지 적을 수 있습니다.">
          <Textarea id="description" name="description" defaultValue={initial.description} maxLength={5000} rows={8} required />
        </Field>
      </section>

      <section data-step="2" hidden={step !== 2} className="flex flex-col gap-5">
        {scheduleLocked && (
          <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
            지원자가 있어 예산과 모집 일정은 바꿀 수 없습니다. 예상 기간만 고칠 수 있습니다. 바꾸면 지원자에게 알림이 갑니다.
          </p>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field id="budget_min" label="최소 예산 (만 원, 필수)">
            <Input id="budget_min" name="budget_min" type="number" inputMode="numeric" min={1} max={BUDGET_MAX_MANWON} step={1}
              defaultValue={initial.budget_min} required readOnly={scheduleLocked} />
          </Field>
          <Field id="budget_max" label="최대 예산 (만 원, 필수)">
            <Input id="budget_max" name="budget_max" type="number" inputMode="numeric" min={1} max={BUDGET_MAX_MANWON} step={1}
              defaultValue={initial.budget_max} required readOnly={scheduleLocked} />
          </Field>
        </div>
        <Field id="duration_days" label="예상 기간 (일, 필수)">
          <Input id="duration_days" name="duration_days" type="number" inputMode="numeric" min={1} max={365} step={1}
            defaultValue={initial.duration_days} required />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field id="recruit_start" label="모집 시작일 (필수)" hint="시작일이 오늘보다 뒤면 그날까지 '모집 예정'으로 보입니다.">
            <Input id="recruit_start" name="recruit_start" type="date" min={mode === "create" ? today : undefined}
              defaultValue={initial.recruit_start} required readOnly={scheduleLocked} />
          </Field>
          <Field id="recruit_end" label="모집 마감일 (필수)" hint="마감일 23시 59분까지 지원을 받습니다.">
            <Input id="recruit_end" name="recruit_end" type="date" min={today} defaultValue={initial.recruit_end} required readOnly={scheduleLocked} />
          </Field>
        </div>
      </section>

      <section data-step="3" hidden={step !== 3} className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">필요한 기술 (하나 이상)</legend>
          <div className="flex flex-wrap gap-2">
            {SKILL_OPTIONS.map((s) => (
              <label key={s} className={chip}>
                <input type="checkbox" name="skills" value={s} defaultChecked={initial.skills.includes(s)} />
                {s}
              </label>
            ))}
          </div>
        </fieldset>
        <Field id="skills_custom" label="목록에 없는 기술" hint="쉼표로 나눠 적어 주세요. 비슷한 이름은 하나로 모읍니다. 모두 20개까지입니다.">
          <Input id="skills_custom" name="skills_custom" defaultValue={customSkills.join(", ")} maxLength={300} placeholder="예: Supabase, Tailwind" />
        </Field>
      </section>

      <div className="flex justify-between gap-2">
        <Button type="button" variant="outline" onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={step === 1}>이전</Button>
        {/* key를 달리해 두 버튼을 다른 DOM 요소로 만든다. 같은 요소를 재사용하면 "다음" 클릭 도중 type이 submit으로 바뀌어 바로 저장된다. */}
        {step < 3 ? (
          <Button key="next" type="button" onClick={goNext}>다음</Button>
        ) : (
          <Button key="submit" type="submit" disabled={pending}>{pending ? "저장 중" : mode === "create" ? "등록하기" : "저장하기"}</Button>
        )}
      </div>
    </form>
  );
}
