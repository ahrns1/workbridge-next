import { ForgotForm } from "./forgot-form";

export const metadata = { title: "비밀번호 찾기 | 워크브릿지" };

export default function ForgotPasswordPage() {
  return (
    <main className="page">
      <h1 className="t-h1">비밀번호 찾기</h1>
      <ForgotForm />
    </main>
  );
}
