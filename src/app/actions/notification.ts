"use server";
// 알림 읽음(RFP 3.3.2): 알림을 누르면 읽음으로 바꾸고 그 알림의 화면으로 간다. 목록에서 일괄 읽음.
// RLS가 본인 알림만, 열 권한이 read_at만 바꾸게 막는다.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/auth";
import { isUuid } from "@/lib/projects";
import { safeNext } from "@/lib/safe-next";

export async function openNotification(fd: FormData): Promise<void> {
  const id = String(fd.get("id") ?? "");
  if (!isUuid(id)) redirect("/notifications");
  const user = await getUser();
  if (!user) redirect("/login?next=%2Fnotifications");
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  const { data } = await supabase.from("notifications").select("link").eq("id", id).maybeSingle();
  revalidatePath("/", "layout");
  // 링크는 DB 함수가 만든 사이트 안 경로다. 그래도 바깥 주소로 가지 않게 한 번 더 거른다.
  redirect(safeNext(data?.link, "/notifications"));
}

export async function markAllNotificationsRead(): Promise<void> {
  const user = await getUser();
  if (!user) redirect("/login?next=%2Fnotifications");
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  revalidatePath("/", "layout");
  redirect("/notifications?read=all");
}
