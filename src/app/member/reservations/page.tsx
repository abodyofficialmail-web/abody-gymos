import { LabBookingPage } from "@/components/member/lab/LabBookingPage";
import { resolveMemberLabSession } from "@/lib/memberLabSession";

export default async function MemberReservationsPage() {
  const session = await resolveMemberLabSession();
  return <LabBookingPage phase1Pilot={session.phase1Pilot} />;
}
