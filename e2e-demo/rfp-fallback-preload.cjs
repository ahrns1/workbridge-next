// RFP 답변 칸 165 "주 모델이 붐비면 대체 모델로 넘긴다"의 실제 동작 결과용(2026-12-17).
// 로컬 next dev 서버 프로세스에 미리 불러온다: NODE_OPTIONS="--require ./e2e-demo/rfp-fallback-preload.cjs" npx next dev
// 주 모델(AI_MODEL, 기본 gemini-3.8-flash)로 가는 Google 요청만 보내지 않고 503(바쁨)으로 답한다.
// 대체 모델 요청과 그 밖의 모든 요청은 그대로 실제로 보낸다. 앱 코드는 바꾸지 않는다.
const PRIMARY = process.env.AI_MODEL || "gemini-3.8-flash";
const realFetch = globalThis.fetch;
globalThis.fetch = async function (input, init) {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.includes("generativelanguage.googleapis.com") && url.includes(`/models/${PRIMARY}:`)) {
    console.log(`[시험 장치] ${new Date().toISOString()} 주 모델 ${PRIMARY} 요청을 보내지 않고 503으로 답함`);
    return new Response(JSON.stringify({ error: { code: 503, message: "The model is overloaded. Please try again later. (rfp 165 test)", status: "UNAVAILABLE" } }),
      { status: 503, headers: { "Content-Type": "application/json" } });
  }
  if (url.includes("generativelanguage.googleapis.com")) {
    const m = url.match(/models\/([^:]+):/);
    console.log(`[시험 장치] ${new Date().toISOString()} 실제 Google 요청 보냄: 모델 ${m ? m[1] : "?"}`);
    const res = await realFetch(input, init);
    console.log(`[시험 장치] ${new Date().toISOString()} 실제 Google 응답 ${res.status}`);
    return res;
  }
  return realFetch(input, init);
};
console.log(`[시험 장치] 불러옴: 주 모델 ${PRIMARY}만 503`);
