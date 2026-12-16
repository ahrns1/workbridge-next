"use server";
// 역할 선택과 프로필 저장. 서버에서 세션을 다시 확인하고, DB에서는 RLS와 열 권한이 다시 막는다.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUser, getProfile } from "@/lib/auth";
import { BUSINESS_FIELDS, CATEGORIES, normalizeSkills } from "@/lib/options";
import { safeNext } from "@/lib/safe-next";
import type { FormState } from "./auth";

export async function chooseRole(formData: FormData): Promise<void> {
  const next = safeNext(String(formData.get("next") ?? ""));
  const role = String(formData.get("role") ?? "");
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/onboarding/role")}`);
  if (role !== "client" && role !== "freelancer") redirect(`/onboarding/role?next=${encodeURIComponent(next)}`);

  const profile = await getProfile(user.id);
  if (!profile?.role) {
    const supabase = await createClient();
    const { data, error } = await supabase.from("profiles").update({ role }).eq("id", user.id).is("role", null).select("role");
    if (error) redirect(`/onboarding/role?next=${encodeURIComponent(next)}&error=1`);
    // 다른 탭에서 먼저 정했으면 0행이다. 이미 정한 역할로 프로필 화면에 간다.
    if (!data?.length) redirect(`/me/profile?next=${encodeURIComponent(next)}&already=1`);
  }
  // 역할을 고른 뒤 프로필 입력으로 유도하고, 저장하면 원래 가려던 곳(next)으로 돌아간다.
  redirect(`/me/profile?next=${encodeURIComponent(next)}&first=1`);
}

function text(formData: FormData, key: string, max: number): string | null {
  const v = String(formData.get(key) ?? "").trim();
  return v ? v.slice(0, max) : null;
}

function url(formData: FormData, key: string): string | null | "invalid" {
  const v = text(formData, key, 300);
  if (!v) return null;
  return /^https?:\/\/\S+$/.test(v) ? v : "invalid";
}

function int(formData: FormData, key: string, min: number, max: number): number | null | "invalid" {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : "invalid";
}

export async function saveProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const nextRaw = String(formData.get("next") ?? "");
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/me/profile")}`);
  const profile = await getProfile(user.id);
  if (!profile?.role) redirect("/onboarding/role");

  const name = text(formData, "name", 50);
  if (!name) return { error: "이름을 입력해 주세요." };
  const avatar = text(formData, "avatar_url", 500);
  const avatarPrefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${user.id}/`;
  const ownUpload = !!avatar && avatar.startsWith(avatarPrefix) && !avatar.slice(avatarPrefix.length).includes("/");
  if (avatar && avatar !== profile.avatar_url && !ownUpload) {
    return { error: "프로필 이미지 주소가 올바르지 않습니다. 이미지를 다시 올려 주세요." };
  }
  const update: Record<string, unknown> = { name, bio: text(formData, "bio", 2000), avatar_url: avatar };
  let removedImages: string[] = [];

  if (profile.role === "client") {
    const field = text(formData, "business_field", 30);
    if (!field || !(BUSINESS_FIELDS as readonly string[]).includes(field)) return { error: "사업 분야를 골라 주세요." };
    const etc = text(formData, "business_field_etc", 100);
    if (field === "기타" && !etc) return { error: "사업 분야 '기타'의 내용을 적어 주세요." };
    const website = url(formData, "website_url");
    if (website === "invalid") return { error: "웹사이트 주소는 http:// 또는 https://로 시작해야 합니다." };
    Object.assign(update, {
      company_name: text(formData, "company_name", 100),
      business_field: field,
      business_field_etc: field === "기타" ? etc : null,
      website_url: website,
    });
  } else {
    const categories = formData.getAll("categories").map(String).filter((c) => (CATEGORIES as readonly string[]).includes(c));
    const custom = String(formData.get("skills_custom") ?? "").split(",");
    const skills = normalizeSkills([...formData.getAll("skills").map(String), ...custom]);
    const career = int(formData, "career_years", 0, 60);
    const rate = int(formData, "hourly_rate", 0, 10_000_000);
    const portfolio = url(formData, "portfolio_url");
    if (categories.length === 0) return { error: "활동 분야를 하나 이상 골라 주세요." };
    if (skills.length === 0) return { error: "기술 스택을 하나 이상 골라 주세요." };
    if (career === null || career === "invalid") return { error: "경력 연수를 0~60 사이 숫자로 입력해 주세요." };
    if (rate === null || rate === "invalid") return { error: "시간당 단가를 0 이상의 숫자(원)로 입력해 주세요." };
    if (portfolio === "invalid") return { error: "포트폴리오 주소는 http:// 또는 https://로 시작해야 합니다." };
    // 포트폴리오 이미지: 본인 폴더에 올린 공개 주소만, 최대 6장. DB 검사 제약도 같은 조건을 다시 본다.
    const images = [...new Set(formData.getAll("portfolio_images").map(String).filter(Boolean))];
    const imagePrefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolios/${user.id}/`;
    if (images.length > 6) return { error: "포트폴리오 이미지는 6장까지 올릴 수 있습니다." };
    if (images.some((u) => !u.startsWith(imagePrefix) || !/^[A-Za-z0-9._-]{1,100}$/.test(u.slice(imagePrefix.length)))) {
      return { error: "포트폴리오 이미지 주소가 올바르지 않습니다. 이미지를 다시 올려 주세요." };
    }
    removedImages = profile.portfolio_images.filter((u) => !images.includes(u)).map((u) => u.slice(imagePrefix.length - user.id.length - 1));
    Object.assign(update, { categories, skills, career_years: career, hourly_rate: rate, portfolio_url: portfolio, portfolio_images: images });
  }

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update(update).eq("id", user.id);
  if (error) return { error: `저장하지 못했습니다. (${error.message})` };
  // 목록에서 뺀 포트폴리오 이미지 파일을 지운다(본인 폴더 정책). 실패해도 프로필 저장은 끝났으므로 막지 않는다.
  const ownRemoved = removedImages.filter((p) => p.startsWith(`${user.id}/`));
  if (ownRemoved.length) {
    const { error: rmErr } = await supabase.storage.from("portfolios").remove(ownRemoved);
    if (rmErr) console.error("portfolio remove failed", user.id, rmErr.message);
  }

  revalidatePath("/", "layout");
  if (nextRaw) redirect(safeNext(nextRaw));
  return { notice: "프로필을 저장했습니다." };
}
