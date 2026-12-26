"use client";
// 프로필 이미지: 브라우저에서 본인 폴더(avatars/{user_id}/)로 올리고, 공개 주소를 폼에 담는다.
// 버킷 정책이 남의 폴더 쓰기를 막고, 저장할 때 서버가 주소를 다시 검사한다.
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Label } from "@/components/ui/label";
import { safeImageUrl } from "@/lib/image";

const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export function AvatarField({ userId, initialUrl }: { userId: string; initialUrl: string | null }) {
  const [url, setUrl] = useState(initialUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const ext = TYPES[file.type];
    if (!ext) return setError("PNG, JPG, WEBP 이미지만 올릴 수 있습니다.");
    if (file.size > 2 * 1024 * 1024) return setError("2MB 이하 이미지만 올릴 수 있습니다.");
    setBusy(true);
    const supabase = createClient();
    const path = `${userId}/${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type });
    setBusy(false);
    if (upErr) return setError(`이미지를 올리지 못했습니다. (${upErr.message})`);
    setUrl(supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="avatar">프로필 이미지</Label>
      <div className="flex items-center gap-4">
        {safeImageUrl(url) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={safeImageUrl(url)!} alt="프로필 이미지 미리 보기" className="size-16 shrink-0 rounded-full border border-border object-cover" />
        ) : (
          <div className="size-16 shrink-0 rounded-full border border-dashed border-border" aria-hidden />
        )}
        <input id="avatar" type="file" accept="image/png,image/jpeg,image/webp" onChange={onChange} disabled={busy} className="min-w-0 text-sm" />
      </div>
      <input type="hidden" name="avatar_url" value={url} />
      {busy && <p className="text-sm text-muted-foreground">올리는 중</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="help">이미지를 고른 뒤 아래 저장 버튼을 눌러야 프로필에 반영됩니다.</p>
    </div>
  );
}
