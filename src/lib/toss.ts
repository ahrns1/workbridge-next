// 토스페이먼츠 테스트 클라이언트 키(공개 값, 브라우저 번들에 들어간다). 시크릿 키는 Supabase 함수 비밀에만 있다.
// 환경변수 NEXT_PUBLIC_TOSS_CLIENT_KEY가 있으면 그 값을 쓴다. 기본값은 이 서비스의 테스트 키다(실결제 불가).
export const TOSS_CLIENT_KEY = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY || "test_ck_c19DGq51dfAh8PiQxQisrxw2ADrrLWsE51";
