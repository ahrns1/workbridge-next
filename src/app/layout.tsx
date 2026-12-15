import type { Metadata } from "next";
import { Toaster } from "@/components/ui/sonner";
import { SiteHeader } from "@/components/site-header";
import { AuthSync } from "@/components/auth-sync";
import "./globals.css";

export const metadata: Metadata = {
  title: "워크브릿지",
  description: "의뢰인과 프리랜서를 안전하게 연결하는 외주 매칭 플랫폼",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">
        <SiteHeader />
        {children}
        <Toaster />
        <AuthSync />
      </body>
    </html>
  );
}
