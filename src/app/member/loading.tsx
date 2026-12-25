import { LabPageSkeleton, LabSplash } from "@/components/member/lab/LabChrome";
import { resolveMemberLabSession } from "@/lib/memberLabSession";

export default async function MemberLoading() {
  const session = await resolveMemberLabSession();
  if (!session.lab) return null;
  if (!session.authed) return <LabSplash />;
  return <LabPageSkeleton title="読み込み中" nav="home" />;
}
