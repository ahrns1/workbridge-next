// 프로젝트 등록(RFP 3.2.1). 들어오기 전에 로그인, 역할, 필수 프로필을 확인하고, 끝나면 이 화면으로 돌아온다.
import { Suspense } from "react";
import Link from "next/link";
import { requireCompleteProfile } from "@/lib/auth";
import { todayKst } from "@/lib/projects";
import { buttonVariants } from "@/components/ui/button";
import { ProjectForm } from "../project-form";

export const metadata = { title: "프로젝트 등록 | 워크브릿지" };
// 예산 단계의 AI 단가 분석이 이 화면의 서버 함수로 돈다(최대 약 3분).
export const maxDuration = 180;

async function NewProjectBody() {
  const { profile } = await requireCompleteProfile("/projects/new");
  if (profile.role !== "client") {
    return (
      <div className="flex flex-col gap-3">
        <p role="status" className="rounded-lg border border-border p-4 text-sm">프로젝트 등록은 의뢰인만 할 수 있습니다. 프리랜서는 프로젝트를 찾아 지원할 수 있습니다.</p>
        <Link className={buttonVariants({ variant: "outline" })} href="/projects">프로젝트 찾기</Link>
      </div>
    );
  }
  const today = todayKst();
  return (
    <ProjectForm mode="create" today={today} scheduleLocked={false} initial={{
      title: "", description: "", category: "", skills: [],
      budget_min: "", budget_max: "", duration_days: "", recruit_start: today, recruit_end: "",
    }} />
  );
}

export default function NewProjectPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-12">
      <h1 className="text-2xl font-bold">프로젝트 등록</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중</p>}>
        <NewProjectBody />
      </Suspense>
    </main>
  );
}
