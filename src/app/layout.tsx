import type { Metadata, Viewport } from "next";
import "./globals.css";
import { study } from "@/config/study";

export const metadata: Metadata = {
  title: study.title,
  description: "A 5-minute reaction-time study.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f5f5f4",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
