// 제출 문서 내보내기: 마크다운을 PDF로, ERD의 mermaid 그림을 PNG로 만든다.
// 사용: node scripts/doc-export.mjs pdf docs/API.md docs/team1_API_v1.0.pdf
//       node scripts/doc-export.mjs png docs/ERD.md docs/team1_ERD_v1.0.png
// 헤드리스 Chrome으로 렌더링한다. marked와 mermaid는 jsdelivr에서 읽는다(인터넷 필요).
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [, , mode, input, output] = process.argv;
if (!["pdf", "png"].includes(mode) || !input || !output) {
  console.error("사용: node scripts/doc-export.mjs pdf|png <입력.md> <출력>");
  process.exit(1);
}
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const md = readFileSync(input, "utf8");
const fontUrl = pathToFileURL(resolve("node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2")).href;

const style = `
@font-face { font-family: Pretendard; src: url('${fontUrl}') format('woff2'); font-weight: 45 920; }
body { font-family: Pretendard, 'Apple SD Gothic Neo', sans-serif; color: #1a1d23; margin: 0; padding: 28px 36px; font-size: 12px; line-height: 1.6; }
h1 { font-size: 22px; border-bottom: 2px solid #1a1d23; padding-bottom: 6px; }
h2 { font-size: 17px; margin-top: 26px; border-bottom: 1px solid #c9ced6; padding-bottom: 4px; }
h3 { font-size: 14px; margin-top: 20px; }
table { border-collapse: collapse; width: 100%; margin: 8px 0 14px; page-break-inside: auto; }
tr { page-break-inside: avoid; }
th, td { border: 1px solid #c9ced6; padding: 4px 6px; text-align: left; vertical-align: top; font-size: 11px; }
th { background: #eef1f5; }
code { font-family: Menlo, monospace; font-size: 10.5px; background: #f3f4f6; padding: 0 3px; border-radius: 3px; word-break: break-all; }
pre { background: #f3f4f6; padding: 8px; white-space: pre-wrap; }
.mermaid { background: #fff; }
`;

const body = mode === "png"
  ? `<div id="out"></div>`
  : `<div id="doc"></div>`;

const script = mode === "png"
  ? `
import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";
const src = ${JSON.stringify(md)};
const m = src.match(/\`\`\`mermaid\\n([\\s\\S]*?)\`\`\`/);
mermaid.initialize({ startOnLoad: false, theme: "neutral", er: { useMaxWidth: false }, fontFamily: "Pretendard, Apple SD Gothic Neo, sans-serif" });
const { svg } = await mermaid.render("erd", m[1]);
document.getElementById("out").innerHTML = svg;
const el = document.querySelector("#out svg");
const box = el.getBoundingClientRect();
document.title = "SIZE:" + Math.ceil(box.width + 80) + "x" + Math.ceil(box.height + 80);
`
  : `
import { marked } from "https://cdn.jsdelivr.net/npm/marked@15/lib/marked.esm.js";
import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";
const src = ${JSON.stringify(md)};
const doc = document.getElementById("doc");
doc.innerHTML = marked.parse(src);
document.querySelectorAll("code.language-mermaid").forEach((c) => {
  const div = document.createElement("div"); div.className = "mermaid"; div.textContent = c.textContent; c.parentElement.replaceWith(div);
});
mermaid.initialize({ startOnLoad: false, theme: "neutral", fontFamily: "Pretendard, Apple SD Gothic Neo, sans-serif" });
await mermaid.run();
document.title = "READY";
`;

const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><style>${style}</style></head><body>${body}<script type="module">${script}</script></body></html>`;
const dir = mkdtempSync(join(tmpdir(), "doc-export-"));
const page = join(dir, "page.html");
writeFileSync(page, html);
const common = ["--headless=new", "--disable-gpu", "--no-first-run", "--allow-file-access-from-files", "--virtual-time-budget=20000", `--user-data-dir=${join(dir, "profile")}`];

if (mode === "pdf") {
  execFileSync(CHROME, [...common, "--no-pdf-header-footer", `--print-to-pdf=${resolve(output)}`, pathToFileURL(page).href], { stdio: "ignore" });
} else {
  // 1차: 그림 크기를 제목으로 받는다. 2차: 그 크기 창으로 찍는다.
  const dom = execFileSync(CHROME, [...common, "--window-size=4000,4000", "--dump-dom", pathToFileURL(page).href], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const size = dom.match(/<title>SIZE:(\d+)x(\d+)<\/title>/);
  if (!size) throw new Error("mermaid 렌더링 실패");
  execFileSync(CHROME, [...common, "--hide-scrollbars", `--window-size=${size[1]},${size[2]}`, "--force-device-scale-factor=1.5", `--screenshot=${resolve(output)}`, pathToFileURL(page).href], { stdio: "ignore" });
}
console.log(`${mode} → ${output}`);
