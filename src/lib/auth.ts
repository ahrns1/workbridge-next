// 사용자와 프로필 읽기를 한곳에 모은다(Data Access Layer). 서버에서만 쓴다.
import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "client" | "freelancer";

export type Profile = {
  id: string;
  role: Role | null;
  name: string;
  avatar_url: string | null;
  bio: string | null;
  company_name: string | null;
  business_field: string | null;
  business_field_etc: string | null;
  website_url: string | null;
  categories: string[];
  skills: string[];
  career_years: number | null;
  hourly_rate: number | null;
  portfolio_url: string | null;
  portfolio_images: string[];
};

// email 열은 브라우저 권한으로 읽을 수 없다. 본인 이메일은 세션(getClaims)에서 읽는다.
export const PROFILE_COLUMNS =
  "id, role, name, avatar_url, bio, company_name, business_field, business_field_etc, website_url, categories, skills, career_years, hourly_rate, portfolio_url, portfolio_images";

export type SessionUser = { id: string; email: string | null };

export async function getUser(): Promise<SessionUser | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { id: claims.sub, email: (claims.email as string | undefined) ?? null };
}

// 비밀번호 재설정 메일의 링크로 연 세션인지 본다. 보통 로그인으로는 현재 비밀번호 없이 비밀번호를 바꿀 수 없게 한다.
const RECOVERY_SECONDS = 60 * 60;
export async function isRecoverySession(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const amr = data?.claims?.amr as ({ method?: string; timestamp?: number } | string)[] | undefined;
  const now = Date.now() / 1000;
  return !!amr?.some((a) => typeof a === "object" && a.method === "recovery" && now - (a.timestamp ?? 0) < RECOVERY_SECONDS);
}

export async function getProfile(userId: string): Promise<Profile | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle();
  return (data as Profile | null) ?? null;
}

// 로그인이 필요한 화면과 서버 함수에서 부른다. 없으면 로그인 화면으로 보내고 돌아올 주소를 붙인다.
export async function requireUser(next: string): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

export function isProfileComplete(p: Profile | null): boolean {
  if (!p || !p.role || !p.name.trim()) return false;
  if (p.role === "client") {
    return !!p.business_field && (p.business_field !== "기타" || !!p.business_field_etc?.trim());
  }
  return p.categories.length > 0 && p.skills.length > 0 && p.career_years !== null && p.hourly_rate !== null;
}

// 역할이 없으면 역할 선택으로, 프로필이 덜 채워졌으면 프로필 입력으로 보낸다. 끝나면 next로 돌아온다.
export async function requireCompleteProfile(next: string): Promise<{ user: SessionUser; profile: Profile }> {
  const user = await requireUser(next);
  const profile = await getProfile(user.id);
  if (!profile?.role) redirect(`/onboarding/role?next=${encodeURIComponent(next)}`);
  if (!isProfileComplete(profile)) redirect(`/me/profile?next=${encodeURIComponent(next)}&required=1`);
  return { user, profile: profile! };
}

// 로그인 직후 갈 곳: 역할이 없으면 역할 선택, 있으면 next.
export async function pathAfterLogin(userId: string, next: string): Promise<string> {
  const profile = await getProfile(userId);
  if (!profile?.role) return `/onboarding/role?next=${encodeURIComponent(next)}`;
  return next;
}
