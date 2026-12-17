// 제출용 시연 영상 후처리(2026-12-17): rfp-full-demo.spec.ts가 남긴 full.webm에서 cuts.json의 구간(AI 대기, 사람 결제 대기)을 잘라
// 한 편의 mp4(H.264)로 만든다. 자른 자리는 화면 자막이 미리 알린다. 필요: Homebrew ffmpeg.
// 실행: node e2e-demo/rfp-full-demo-cut.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const DIR = "test-results-demo/full";
const { cuts } = JSON.parse(readFileSync(`${DIR}/cuts.json`, "utf8"));
const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", `${DIR}/full.webm`], { encoding: "utf8" }).trim());
const keep = [];
let from = 0;
for (const [a, b] of [...cuts].sort((x, y) => x[0] - y[0])) {
  if (b > a) { keep.push([from, a]); from = b; }
}
keep.push([from, Number.isFinite(dur) && dur > 0 ? dur : 1e9]);
const parts = keep.map(([a, b], i) => `[0:v]trim=start=${a.toFixed(2)}:end=${b.toFixed(2)},setpts=PTS-STARTPTS[v${i}]`);
const filter = `${parts.join(";")};${keep.map((_, i) => `[v${i}]`).join("")}concat=n=${keep.length}:v=1:a=0[out]`;
const out = `${DIR}/워크브릿지_시연영상.mp4`;
execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", `${DIR}/full.webm`, "-filter_complex", filter, "-map", "[out]",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-r", "25", "-movflags", "+faststart", out], { stdio: "inherit" });
const outDur = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out], { encoding: "utf8" }).trim();
console.log(`원본 ${dur.toFixed(1)}초, 남긴 구간 ${JSON.stringify(keep.map(([a, b]) => [Math.round(a), Math.round(b)]))}`);
console.log(`[영상] ${out} ${Number(outDur).toFixed(1)}초, ${(statSync(out).size / 1048576).toFixed(1)} MiB`);
