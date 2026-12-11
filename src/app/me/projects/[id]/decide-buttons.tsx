"use client";
// 지원 수락, 거절, 모집 마감 버튼. 되돌릴 수 없으므로 한 번 더 묻는다. 서버와 DB 함수가 다시 검사한다.
import { decideApplication, closeRecruitment } from "@/app/actions/application";
import { Button } from "@/components/ui/button";

export function DecideButtons({ projectId, applicationId, name }: { projectId: string; applicationId: string; name: string }) {
  return (
    <div className="flex gap-2">
      <form action={decideApplication} onSubmit={(e) => {
        if (!window.confirm(`${name} 님의 지원을 수락할까요? 나머지 대기 중인 지원은 모두 자동으로 거절되고 알림이 갑니다.`)) e.preventDefault();
      }}>
        <input type="hidden" name="project_id" value={projectId} />
        <input type="hidden" name="application_id" value={applicationId} />
        <input type="hidden" name="decision" value="accept" />
        <Button type="submit" size="sm">수락</Button>
      </form>
      <form action={decideApplication} onSubmit={(e) => {
        if (!window.confirm(`${name} 님의 지원을 거절할까요? 되돌릴 수 없습니다.`)) e.preventDefault();
      }}>
        <input type="hidden" name="project_id" value={projectId} />
        <input type="hidden" name="application_id" value={applicationId} />
        <input type="hidden" name="decision" value="reject" />
        <Button type="submit" size="sm" variant="outline">거절</Button>
      </form>
    </div>
  );
}

export function CloseRecruitmentButton({ projectId, pending }: { projectId: string; pending: number }) {
  return (
    <form action={closeRecruitment} onSubmit={(e) => {
      const msg = pending > 0
        ? `모집을 마감할까요? 대기 중인 지원 ${pending}건이 모두 거절되고 알림이 갑니다. 되돌릴 수 없습니다.`
        : "모집을 마감할까요? 되돌릴 수 없습니다.";
      if (!window.confirm(msg)) e.preventDefault();
    }}>
      <input type="hidden" name="project_id" value={projectId} />
      <Button type="submit" size="sm" variant="destructive">모집 마감</Button>
    </form>
  );
}
