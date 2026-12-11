"use server";
// 북마크 토글(RFP 3.4.1). 있으면 지우고 없으면 만든다. RLS가 본인 것만 다루게 막는다.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/auth";
import { isUuid } from "@/lib/projects";
import { safeNext } from "@/lib/safe-next";

export async function toggleBookmark(fd: FormData): Promise<void> {
  const projectId = String(fd.get("project_id") ?? "");
  const back = safeNext(String(fd.get("next") ?? ""), isUuid(projectId) ? `/projects/${projectId}` : "/projects");
  if (!isUuid(projectId)) redirect(back);
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(back)}`);
  const supabase = await createClient();
  const { data: existing } = await supabase.from("bookmarks").select("project_id")
    .eq("user_id", user.id).eq("project_id", projectId).maybeSingle();
  if (existing) {
    await supabase.from("bookmarks").delete().eq("user_id", user.id).eq("project_id", projectId);
  } else {
    // 두 번 눌러 같은 행이 겹치면(23505) 이미 저장된 것이므로 그대로 둔다.
    await supabase.from("bookmarks").insert({ user_id: user.id, project_id: projectId });
  }
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/me/bookmarks");
  redirect(back);
}
