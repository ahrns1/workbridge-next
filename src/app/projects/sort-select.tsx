"use client";
// 정렬 선택칸. 고르면 검색 조건을 유지한 주소로 이동한다.
import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/select";

export function SortSelect({ options, value }: { options: { value: string; label: string; href: string }[]; value: string }) {
  const router = useRouter();
  return (
    <Select key={value} aria-label="정렬" defaultValue={value}
      onChange={(e) => { const o = options.find((x) => x.value === e.target.value); if (o) router.push(o.href); }}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </Select>
  );
}
