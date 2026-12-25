import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Saira } from "next/font/google";
import "./globals.css";

const saira = Saira({ subsets: ["latin", "vietnamese"], axes: ["wdth"], variable: "--font-saira", display: "swap" });
const beVietnam = Be_Vietnam_Pro({ subsets: ["latin", "vietnamese"], weight: ["400", "600"], variable: "--font-be-vietnam", display: "swap" });

const title = "DT Le Truong | AI Engineer";
const description =
  "AI engineer in Ho Chi Minh City building multi-agent systems, LLM products and the backends that keep them running.";

export const metadata: Metadata = {
  metadataBase: new URL("https://dt-shouyilee.vercel.app"),
  title,
  description,
  keywords: ["AI Engineer", "Machine Learning", "Python", "LangGraph", "FastAPI", "Flutter", "Vietnam", "Portfolio", "DT Le Truong"],
  authors: [{ name: "DT Le Truong", url: "https://github.com/ShouyiLeee" }],
  creator: "DT Le Truong",
  openGraph: { type: "website", locale: "en_US", url: "/", title, description, siteName: "DT Le Truong" },
  twitter: { card: "summary_large_image", title, description },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#04070d", colorScheme: "dark" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${saira.variable} ${beVietnam.variable}`}>
      <body>{children}</body>
    </html>
  );
}
