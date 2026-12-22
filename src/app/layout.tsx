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
const TITLE = "부동산 매매진단";
const DESCRIPTION = "몇 가지 질문으로 내 대출 한도와 매매·전세 가능 여부, 월 상환액까지 확인해보세요.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: TITLE,
    images: [{ url: "/og-image-v2.png", width: 1024, height: 500 }],
    locale: "ko_KR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og-image-v2.png"],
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
