"use client";
// 소프트 삭제 확인. 지우기 전에 한 번 더 묻는다. 서버와 DB가 다시 검사한다.
import { deleteProject } from "@/app/actions/project";
import { Button } from "@/components/ui/button";

export function DeleteProjectButton({ id }: { id: string }) {
  return (
    <form action={deleteProject} onSubmit={(e) => {
      if (!window.confirm("이 프로젝트를 삭제할까요? 목록과 검색에서 사라집니다.")) e.preventDefault();
    }}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="destructive" size="sm">삭제</Button>
    </form>
  );
}
