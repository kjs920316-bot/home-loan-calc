import type { Metadata } from "next";
import { Geist_Mono } from "next/font/google";
import BackButtonHandler from "@/components/BackButtonHandler";
import UpdateNotice from "@/components/UpdateNotice";
import "./globals.css";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_URL = "https://home-loan-calc-eosin.vercel.app";
const TITLE = "LTV·DSR 대출계산기 - 내 예산 아파트 찾기 | 부동산 매매진단";
const DESCRIPTION =
  "보유 현금과 연봉으로 주택담보대출 한도(LTV·DSR)·대출이자·월 상환액·취득세를 계산하고, 그 예산으로 살 수 있는 서울·경기·인천 아파트를 실거래가로 찾아보세요.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: TITLE,
    images: [{ url: "/og-image-v3.png", width: 1200, height: 630 }],
    locale: "ko_KR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og-image-v3.png"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${geistMono.variable} h-full antialiased`}>
      <head>
        <link
          rel="stylesheet"
          as="style"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.css"
        />
      </head>
      <body className="min-h-full flex flex-col">
        <BackButtonHandler />
        <UpdateNotice />
        {children}
      </body>
    </html>
  );
}
