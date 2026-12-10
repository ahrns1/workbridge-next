// 서버용 Supabase 클라이언트(Server Component, Server Action, Route Handler).
// 세션은 쿠키에 있고, 데이터 접근은 로그인한 사용자 권한으로 RLS가 거른다.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          // Server Component에서는 쿠키를 쓸 수 없다. 세션 갱신은 src/proxy.ts가 한다.
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch (error) {
            // Route Handler와 Server Action에서는 쓰기가 되어야 한다. 실패를 개발 중에 보이게 한다.
            if (process.env.NODE_ENV !== "production") console.warn("[supabase] cookie set skipped", error);
          }
        },
      },
    },
  );
}
