"use client";
// 포트폴리오 이미지(RFP 5): 브라우저에서 본인 폴더(portfolios/{user_id}/)로 올리고, 공개 주소 목록을 폼에 담는다.
// 버킷 정책이 남의 폴더 쓰기를 막고, 저장할 때 서버와 DB 검사 제약이 주소를 다시 검사한다.
// 목록에서 뺀 이미지 파일: 저장된 것은 저장할 때 서버가, 아직 저장하지 않은 것은 빼는 즉시 브라우저가 지운다.
import { useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { safeImageUrl } from "@/lib/image";

const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const PORTFOLIO_MAX = 6;

export function PortfolioField({ userId, initialUrls }: { userId: string; initialUrls: string[] }) {
  const [urls, setUrls] = useState<string[]>(initialUrls);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 화면 스크립트가 붙기 전에 고른 파일은 변경 이벤트가 사라진다. 붙은 뒤에만 입력을 켠다.
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);

  // 이번 화면에서 올렸지만 아직 저장하지 않은 이미지는 빼는 즉시 파일도 지운다(저장된 이미지는 저장 때 서버가 지운다).
  async function remove(u: string) {
    setUrls((prev) => prev.filter((x) => x !== u));
    if (initialUrls.includes(u)) return;
    const marker = "/object/public/portfolios/";
    const path = u.slice(u.indexOf(marker) + marker.length);
    if (path.startsWith(`${userId}/`)) await createClient().storage.from("portfolios").remove([path]);
  }

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    setError(null);
    if (urls.length + files.length > PORTFOLIO_MAX) return setError(`포트폴리오 이미지는 ${PORTFOLIO_MAX}장까지 올릴 수 있습니다.`);
    for (const f of files) {
      if (!TYPES[f.type]) return setError("PNG, JPG, WEBP 이미지만 올릴 수 있습니다.");
      if (f.size > 5 * 1024 * 1024) return setError("5MB 이하 이미지만 올릴 수 있습니다.");
    }
    setBusy(true);
    const supabase = createClient();
    const added: string[] = [];
    for (const [i, f] of files.entries()) {
      const path = `${userId}/${Date.now()}-${i}.${TYPES[f.type]}`;
      const { error: upErr } = await supabase.storage.from("portfolios").upload(path, f, { contentType: f.type });
      if (upErr) {
        setError(`이미지를 올리지 못했습니다. (${upErr.message})`);
        break;
      }
      added.push(supabase.storage.from("portfolios").getPublicUrl(path).data.publicUrl);
    }
    setBusy(false);
    setUrls((prev) => [...prev, ...added]);
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-base font-semibold">포트폴리오 이미지 ({urls.length}/{PORTFOLIO_MAX})</legend>
      {urls.length > 0 && (
        <ul className="grid grid-cols-3 gap-2" aria-label="올린 포트폴리오 이미지">
          {urls.map((u, i) => (
            <li key={u} className="relative">
              {safeImageUrl(u) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={safeImageUrl(u)!} alt={`포트폴리오 이미지 ${i + 1}`} className="aspect-square w-full rounded-lg border border-border object-cover" />
              )}
              <button type="button" onClick={() => remove(u)}
                className="absolute right-1 top-1 rounded-md bg-background/90 px-2 py-0.5 text-xs" aria-label={`포트폴리오 이미지 ${i + 1} 빼기`}>
                빼기
              </button>
              <input type="hidden" name="portfolio_images" value={u} />
            </li>
          ))}
        </ul>
      )}
      {urls.length < PORTFOLIO_MAX && (
        <input id="portfolio_images" aria-label="포트폴리오 이미지 올리기" type="file" multiple accept="image/png,image/jpeg,image/webp"
          onChange={onChange} disabled={busy || !ready} className="text-sm" />
      )}
      {busy && <p className="text-sm text-muted-foreground">올리는 중</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">작업 화면이나 결과물 이미지를 올립니다. 장당 5MB 이하. 아래 저장 버튼을 눌러야 프로필에 반영됩니다.</p>
    </fieldset>
  );
}
