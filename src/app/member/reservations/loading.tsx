import { LabPageSkeleton } from "@/components/member/lab/LabChrome";
import { resolveMemberLabSession } from "@/lib/memberLabSession";

export default async function ReservationsLoading() {
  const session = await resolveMemberLabSession();
  if (!session.lab) return null;
  return <LabPageSkeleton title="予約管理" nav="reservations" />;
}
