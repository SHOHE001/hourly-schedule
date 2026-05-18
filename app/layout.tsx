import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "schedule",
  description: "個人用日ビュースケジュール (Google Calendar 連携)",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
