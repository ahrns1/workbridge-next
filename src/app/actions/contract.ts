"use server";
// 계약(합의 금액, 서명, 취소), 결제 준비, 납품과 완료 승인, 리뷰(RFP 3.6, 3.7).
// 상태 전환은 DB 함수(workflow 스키마)가 당사자 검사, 행 잠금, 알림을 한 번에 한다. 서버는 세션과 입력 형식만 먼저 본다.
// 리뷰 작성은 RLS(완료 계약의 당사자가 상대에게 1회)와 태그 제약이 다시 막는다.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUser, getProfile } from "@/lib/auth";
import { MANWON, isUuid } from "@/lib/projects";
import { REVIEW_CONTENT_MAX, REVIEW_TAGS } from "@/lib/contracts";
import type { FormState } from "./auth";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

// DB 함수가 막은 이유를 화면 주소의 코드로 바꾼다. 원문은 화면에 내보내지 않는다.
function errorCode(message: string): string {
  if (message.includes("not found")) return "forbidden";
  if (message.includes("only the")) return "role";
  if (message.includes("already signed")) return "signed";
  if (message.includes("out of range")) return "range";
  return "state";
}

async function contractUser(id: string) {
  if (!isUuid(id)) redirect("/me/contracts?error=forbidden");
  const back = `/contracts/${id}`;
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(back)}`);
  return { back, supabase: await createClient() };
}

async function run(id: string, fn: string, args: Record<string, unknown>, done: string): Promise<never> {
  const { back, supabase } = await contractUser(id);
  const { error } = await supabase.rpc(fn, args);
  if (error) redirect(`${back}?error=${errorCode(error.message)}`);
  revalidatePath(back);
  revalidatePath("/me/contracts");
  revalidatePath("/", "layout");
  redirect(`${back}?done=${done}`);
}

export async function proposeAmount(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, "contract_id");
  const manwon = Number(str(fd, "amount"));
  const days = Number(str(fd, "days"));
  if (!Number.isInteger(manwon) || manwon < 1 || manwon > 100_000) return { error: "합의 금액은 1~100,000만 원 사이 정수로 적어 주세요." };
  if (!Number.isInteger(days) || days < 1 || days > 365) return { error: "작업 기간은 1~365일로 적어 주세요." };
  return run(id, "propose_amount", { p_contract: id, p_amount: manwon * MANWON, p_days: days }, "proposed");
}

export async function respondAmount(fd: FormData): Promise<void> {
  const id = str(fd, "contract_id");
  const agree = str(fd, "decision") === "agree";
  await run(id, "respond_amount", { p_contract: id, p_agree: agree }, agree ? "agreed" : "declined");
}

export async function signContract(fd: FormData): Promise<void> {
  const id = str(fd, "contract_id");
  await run(id, "sign_contract", { p_contract: id }, "signed");
}

export async function cancelContract(fd: FormData): Promise<void> {
  const id = str(fd, "contract_id");
  await run(id, "cancel_contract", { p_contract: id }, "cancelled");
}

export async function requestDelivery(fd: FormData): Promise<void> {
  const id = str(fd, "contract_id");
  await run(id, "request_delivery", { p_contract: id }, "delivered");
}

export async function approveCompletion(fd: FormData): Promise<void> {
  const id = str(fd, "contract_id");
  await run(id, "approve_completion", { p_contract: id }, "completed");
}

export type PaymentOrder = { orderId: string; amount: number; orderName: string } | { error: string };

// 결제창을 열기 전에 서버가 주문을 만든다. 금액은 DB 함수가 계약의 합의 금액으로 정한다.
export async function preparePayment(contractId: string): Promise<PaymentOrder> {
  if (!isUuid(contractId)) return { error: "계약을 찾지 못했습니다." };
  const user = await getUser();
  if (!user) return { error: "로그인이 필요합니다." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prepare_payment", { p_contract: contractId });
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) return { error: "결제를 준비하지 못했습니다. 계약 상태를 확인해 주세요." };
  return { orderId: row.order_id, amount: row.amount, orderName: row.order_name };
}

export async function submitReview(_prev: FormState, fd: FormData): Promise<FormState> {
  const contractId = str(fd, "contract_id");
  if (!isUuid(contractId)) return { error: "계약을 찾지 못했습니다." };
  const back = `/contracts/${contractId}`;
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(back)}`);
  const profile = await getProfile(user.id);
  if (!profile?.role) return { error: "역할을 먼저 정해 주세요." };

  const rating = Number(str(fd, "rating"));
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "별점을 1~5 중에서 골라 주세요." };
  const content = str(fd, "content");
  if (!content || content.length > REVIEW_CONTENT_MAX) return { error: `리뷰 내용을 1~${REVIEW_CONTENT_MAX}자로 적어 주세요.` };
  const allowed = REVIEW_TAGS[profile.role] as readonly string[];
  const tags = [...new Set(fd.getAll("tags").map(String))].filter((t) => allowed.includes(t)).slice(0, 5);

  const supabase = await createClient();
  const { data: c } = await supabase.from("contracts").select("client_id, freelancer_id, status").eq("id", contractId).maybeSingle();
  if (!c || c.status !== "completed") return { error: "완료된 계약에만 리뷰를 남길 수 있습니다." };
  const reviewee = c.client_id === user.id ? c.freelancer_id : c.client_id;
  const { error } = await supabase.from("reviews").insert({
    contract_id: contractId, reviewer_id: user.id, reviewee_id: reviewee, rating, content, tags,
  });
  if (error) {
    if (error.code === "23505") return { error: "이 계약에는 이미 리뷰를 남겼습니다. 리뷰는 고칠 수 없습니다." };
    return { error: "리뷰를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요." };
  }
  revalidatePath(back);
  revalidatePath(`/users/${reviewee}`);
  redirect(`${back}?done=reviewed`);
}
