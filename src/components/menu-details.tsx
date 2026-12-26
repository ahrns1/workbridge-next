"use client";
// 좁은 화면의 "메뉴" 펼침. 머리글은 화면을 옮겨도 남아 있으므로 링크를 누르면 닫는다.
export function MenuDetails(props: React.ComponentProps<"details">) {
  return <details {...props} onClick={(e) => { if ((e.target as HTMLElement).closest("a")) e.currentTarget.open = false; }} />;
}
