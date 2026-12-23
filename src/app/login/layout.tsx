import { LabTheme } from "@/components/member/lab/LabChrome";
import { shouldUseLabChrome } from "@/lib/memberLabSession";
import type { Viewport } from "next";

export async function generateViewport(): Promise<Viewport> {
  if (await shouldUseLabChrome()) {
    return { themeColor: "#0E1922", colorScheme: "dark" };
  }
  return {};
}

export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  const lab = await shouldUseLabChrome();
  return (
    <>
      {lab ? <LabTheme /> : null}
      {lab ? <div className="min-h-screen bg-[#0E1922] text-white">{children}</div> : children}
    </>
  );
}
