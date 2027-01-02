import { LabBottomNav } from "@/components/member/lab/LabBottomNav";
import { SupportClient } from "@/components/member/support/SupportClient";
import { resolveMemberLabSession } from "@/lib/memberLabSession";
import { redirect } from "next/navigation";

export default async function MemberSupportPage() {
  const session = await resolveMemberLabSession();
  if (!session.phase1Pilot) redirect("/member");
  return (
    <>
      <SupportClient />
      <LabBottomNav active="support" phase1Pilot />
    </>
  );
}
