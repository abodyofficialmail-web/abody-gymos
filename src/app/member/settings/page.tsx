import { GymShell } from "@/components/gym/GymShell";
import { MemberSettingsPanel } from "@/components/member/MemberSettingsPanel";
import { resolveMemberLabSession } from "@/lib/memberLabSession";
import { redirect } from "next/navigation";

export default async function MemberSettingsPage() {
  const session = await resolveMemberLabSession();
  if (session.lab) redirect("/member?tab=me");
  return (
    <GymShell
      title="設定"
      nav={[
        { href: "/member", label: "マイページ" },
        { href: "/booking", label: "予約" },
        { href: "/login", label: "ログイン" },
      ]}
    >
      <MemberSettingsPanel />
    </GymShell>
  );
}
