// 사용자 공개 프로필(RFP 3.7, 6): 누구나 본다. 프로필(이메일 제외), 평균 별점, 받은 리뷰 목록.
// profiles와 reviews는 RLS로 누구나 읽는다. 이메일 열은 열 권한으로 막혀 있어 고르지 않는다.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate, isUuid } from "@/lib/projects";
import { safeImageUrl } from "@/lib/image";

type Profile = {
  id: string;
  role: "client" | "freelancer" | null;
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
  portfolio_url: string | null;
  portfolio_images: string[];
};

type Review = {
  id: string;
  rating: number;
  content: string;
  tags: string[];
  created_at: string;
  reviewer: { id: string; name: string; role: string | null } | null;
};

export async function generateMetadata(props: PageProps<"/users/[id]">) {
  const { id } = await props.params;
  if (!isUuid(id)) return { title: "프로필 | 워크브릿지" };
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("name").eq("id", id).maybeSingle();
  return { title: `${data?.name || "프로필"} | 워크브릿지` };
}

function Stars({ value }: { value: number }) {
  const full = Math.round(value);
  return <span aria-hidden className="text-primary">{"★".repeat(full)}{"☆".repeat(5 - full)}</span>;
}

async function PublicProfile({ params }: { params: PageProps<"/users/[id]">["params"] }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [{ data: pData }, { data: rData }] = await Promise.all([
    supabase.from("profiles")
      .select("id, role, name, avatar_url, bio, company_name, business_field, business_field_etc, website_url, categories, skills, career_years, portfolio_url, portfolio_images")
      // 삭제된 프로필은 RLS(profiles_select)가 숨긴다. deleted_at은 열 권한이 없어 여기서 거르면 권한 오류로 404가 된다.
      .eq("id", id).maybeSingle(),
    supabase.from("reviews")
      .select("id, rating, content, tags, created_at, reviewer:profiles!reviews_reviewer_id_fkey(id, name, role)")
      .eq("reviewee_id", id).order("created_at", { ascending: false }),
  ]);
  const p = pData as Profile | null;
  if (!p || !p.role) notFound();
  const reviews = (rData as Review[] | null) ?? [];
  const avg = reviews.length ? reviews.reduce((n, r) => n + r.rating, 0) / reviews.length : 0;
  const tagCount = new Map<string, number>();
  reviews.flatMap((r) => r.tags).forEach((t) => tagCount.set(t, (tagCount.get(t) ?? 0) + 1));
  const topTags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const field = p.business_field === "기타" ? p.business_field_etc : p.business_field;

  return (
    <>
      <section className="flex flex-wrap items-center gap-4">
        {p.avatar_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={p.avatar_url} alt="" className="size-16 rounded-full object-cover" />
          : <div aria-hidden className="flex size-16 items-center justify-center rounded-full bg-muted text-xl font-semibold">{p.name.slice(0, 1) || "?"}</div>}
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">{p.name || "이름 없음"}</h1>
          <p className="text-sm text-muted-foreground">{p.role === "client" ? "의뢰인" : "프리랜서"}{p.company_name ? ` · ${p.company_name}` : ""}</p>
          <p className="text-sm" data-testid="rating">
            {reviews.length
              ? <><Stars value={avg} /> 평균 별점 <strong>{avg.toFixed(1)}</strong> · 리뷰 {reviews.length}개</>
              : "아직 받은 리뷰가 없습니다."}
          </p>
        </div>
      </section>

      {p.bio && <p className="whitespace-pre-wrap text-sm leading-relaxed">{p.bio}</p>}

      <section className="flex flex-col gap-2 rounded-xl border border-border p-4 text-sm">
        {p.role === "freelancer" ? (
          <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2">
            <dt className="text-muted-foreground">활동 분야</dt><dd>{p.categories.join(", ") || "-"}</dd>
            <dt className="text-muted-foreground">경력</dt><dd>{p.career_years != null ? `${p.career_years}년` : "-"}</dd>
            <dt className="text-muted-foreground">기술</dt>
            <dd className="flex flex-wrap gap-1">{p.skills.length ? p.skills.map((s) => <span key={s} className="rounded-md bg-muted px-2 py-0.5 text-xs">{s}</span>) : "-"}</dd>
            {p.portfolio_url && <><dt className="text-muted-foreground">포트폴리오</dt><dd><a href={p.portfolio_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">열기</a></dd></>}
          </dl>
        ) : (
          <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2">
            <dt className="text-muted-foreground">사업 분야</dt><dd>{field || "-"}</dd>
            {p.website_url && <><dt className="text-muted-foreground">웹사이트</dt><dd><a href={p.website_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">열기</a></dd></>}
          </dl>
        )}
      </section>

      {p.role === "freelancer" && p.portfolio_images.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">포트폴리오 이미지</h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {p.portfolio_images.map((src, i) => safeImageUrl(src) && (
              <li key={src}>
                <a href={safeImageUrl(src)!} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={safeImageUrl(src)!} alt={`${p.name} 포트폴리오 이미지 ${i + 1}`} className="aspect-square w-full rounded-lg border border-border object-cover" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {topTags.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">많이 받은 태그</h2>
          <ul className="flex flex-wrap gap-2">
            {topTags.map(([t, n]) => <li key={t} className="rounded-full border border-border px-3 py-1 text-sm">{t} {n}</li>)}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">받은 리뷰</h2>
        {reviews.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-sm">거래를 마친 상대가 남긴 리뷰가 여기에 보입니다.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {reviews.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 rounded-xl border border-border p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {r.reviewer ? <Link href={`/users/${r.reviewer.id}`} className="font-medium hover:underline">{r.reviewer.name || "이름 없음"}</Link> : "탈퇴한 사용자"}
                    <span className="text-muted-foreground"> · {r.reviewer?.role === "client" ? "의뢰인" : "프리랜서"}</span>
                  </span>
                  <span><Stars value={r.rating} /> {r.rating}점</span>
                </div>
                {r.tags.length > 0 && <span className="text-xs text-muted-foreground">{r.tags.join(", ")}</span>}
                <p className="whitespace-pre-wrap">{r.content}</p>
                <span className="text-xs text-muted-foreground">{formatDate(r.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default function UserProfilePage(props: PageProps<"/users/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <PublicProfile params={props.params} />
      </Suspense>
    </main>
  );
}
