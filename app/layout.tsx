import type { Metadata } from "next";
import "./globals.css";
import {ThemeToggle} from "./theme-toggle";
import {themeBootstrapScript} from "./theme-script";

export const metadata: Metadata = {
  title: "MatchAnaliz AI · Analiz Paneli",
  description: "Maç tahminleri, sanal kuponlar ve model doğrulama için Türkçe çalışma alanı.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="tr" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeBootstrapScript}}/></head><body>{children}<ThemeToggle/></body></html>;
}
