"use client";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { saveProfile } from "@/app/actions/profile";
import type { FormState } from "@/app/actions/auth";
import type { Profile } from "@/lib/auth";
import { BUSINESS_FIELDS, CATEGORIES, SKILL_OPTIONS } from "@/lib/options";
import { submitKeepingInputs } from "@/lib/keep-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AvatarField } from "./avatar-field";
import { PortfolioField } from "./portfolio-field";

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

const chip = "flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10";

export function ProfileForm({ profile, email, next }: { profile: Profile; email: string | null; next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveProfile, {});
  const [field, setField] = useState(profile.business_field ?? "");
  const customSkills = profile.skills.filter((s) => !(SKILL_OPTIONS as readonly string[]).includes(s));

  useEffect(() => {
    if (state.notice) toast.success(state.notice);
  }, [state]);

  return (
    <form onSubmit={submitKeepingInputs(action)} className="flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      <Field id="email" label="이메일"><Input id="email" value={email ?? ""} disabled /></Field>
      <AvatarField userId={profile.id} initialUrl={profile.avatar_url} />
      <Field id="name" label="이름 (필수)"><Input id="name" name="name" defaultValue={profile.name} maxLength={50} required /></Field>
      <Field id="bio" label="자기소개"><Textarea id="bio" name="bio" defaultValue={profile.bio ?? ""} maxLength={2000} rows={4} /></Field>

      {profile.role === "client" ? (
        <>
          <Field id="company_name" label="회사명"><Input id="company_name" name="company_name" defaultValue={profile.company_name ?? ""} maxLength={100} /></Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-base font-semibold">사업 분야 (필수)</legend>
            <div className="flex flex-wrap gap-2">
              {BUSINESS_FIELDS.map((f) => (
                <label key={f} className={chip}>
                  <input type="radio" name="business_field" value={f} checked={field === f} onChange={() => setField(f)} required />
                  {f}
                </label>
              ))}
            </div>
            {field === "기타" && (
              <Input name="business_field_etc" aria-label="사업 분야 직접 입력" placeholder="사업 분야를 적어 주세요" defaultValue={profile.business_field_etc ?? ""} maxLength={100} required />
            )}
          </fieldset>
          <Field id="website_url" label="웹사이트"><Input id="website_url" name="website_url" type="url" placeholder="https://" defaultValue={profile.website_url ?? ""} /></Field>
        </>
      ) : (
        <>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-base font-semibold">활동 분야 (필수, 여러 개)</legend>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <label key={c} className={chip}>
                  <input type="checkbox" name="categories" value={c} defaultChecked={profile.categories.includes(c)} />
                  {c}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-base font-semibold">기술 스택 (필수, 여러 개)</legend>
            <div className="flex flex-wrap gap-2">
              {SKILL_OPTIONS.map((s) => (
                <label key={s} className={chip}>
                  <input type="checkbox" name="skills" value={s} defaultChecked={profile.skills.includes(s)} />
                  {s}
                </label>
              ))}
            </div>
            <Input name="skills_custom" aria-label="목록에 없는 기술 직접 입력" placeholder="목록에 없는 기술은 쉼표로 나눠 적기 (예: Svelte, Go)" defaultValue={customSkills.join(", ")} />
          </fieldset>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="career_years" label="경력 연수 (필수)"><Input id="career_years" name="career_years" type="number" min={0} max={60} defaultValue={profile.career_years ?? ""} required /></Field>
            <Field id="hourly_rate" label="시간당 단가, 원 (필수)"><Input id="hourly_rate" name="hourly_rate" type="number" min={0} step={1000} defaultValue={profile.hourly_rate ?? ""} required /></Field>
          </div>
          <Field id="portfolio_url" label="포트폴리오 주소"><Input id="portfolio_url" name="portfolio_url" type="url" placeholder="https://" defaultValue={profile.portfolio_url ?? ""} /></Field>
          <PortfolioField userId={profile.id} initialUrls={profile.portfolio_images} />
        </>
      )}

      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? "저장 중" : next ? "저장하고 계속하기" : "저장"}</Button>
    </form>
  );
}
