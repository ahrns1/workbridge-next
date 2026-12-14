import { startTransition, type FormEvent } from "react";

// React 19는 <form action={...}> 제출이 끝나면 오류가 났어도 입력을 처음 값으로 되돌린다.
// 여러 단계 폼에서는 숨은 단계의 필수 칸이 비어 다시 제출할 수 없게 된다(2026-12-14 사용자 시험에서 발견).
// 이 함수는 onSubmit에서 직접 액션을 불러 입력을 그대로 둔다.
export function submitKeepingInputs(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const fd = new FormData(e.currentTarget, submitter);
    startTransition(() => action(fd));
  };
}
