import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "YC Reach — AI Cold Email Engine for GTM & Growth Internships",
  description:
    "Discover US & YC startups, scrape founder and GTM signals, generate hyper-personalized cold emails with Gemini, and send via Gmail SMTP.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full dark antialiased`}
    >
      <body className="min-h-full bg-[#090B10] text-zinc-100 font-sans selection:bg-orange-500/30 selection:text-orange-100">
        {children}
      </body>
    </html>
  );
}
