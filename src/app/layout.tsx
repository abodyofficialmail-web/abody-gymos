import "./globals.css";
import type { Metadata, Viewport } from "next";
import { LabTheme } from "@/components/member/lab/LabChrome";
import { shouldUseLabChrome } from "@/lib/memberLabSession";

export const metadata: Metadata = {
  title: "Abody Gym OS",
};

export async function generateViewport(): Promise<Viewport> {
  if (await shouldUseLabChrome()) {
    return { themeColor: "#0E1922", colorScheme: "dark" };
  }
  return { themeColor: "#f8fafc", colorScheme: "light" };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lab = await shouldUseLabChrome();
  return (
    <html lang="ja" style={lab ? { background: "#0E1922", colorScheme: "dark" } : undefined}>
      <body style={lab ? { background: "#0E1922", color: "#ffffff" } : undefined}>
        {lab ? <LabTheme /> : null}
        {children}
      </body>
    </html>
  );
}
