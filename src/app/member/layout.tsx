import { LabTheme } from "@/components/member/lab/LabChrome";
import { resolveMemberLabSession } from "@/lib/memberLabSession";
import type { Viewport } from "next";
import { redirect } from "next/navigation";

export async function generateViewport(): Promise<Viewport> {
  const session = await resolveMemberLabSession();
  if (!session.lab) return {};
  return { themeColor: "#0E1922", colorScheme: "dark" };
}

export default async function MemberLayout({ children }: { children: React.ReactNode }) {
  const session = await resolveMemberLabSession();
  if (!session.authed) {
    redirect(session.lab ? "/login?lab=1&next=/member" : "/login?next=/member");
  }
  return (
    <>
      {session.lab ? <LabTheme /> : null}
      {session.lab ? <div className="min-h-screen bg-[#0E1922] text-white">{children}</div> : children}
    </>
  );
}
