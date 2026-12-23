import BookingCompleteClient from "./BookingCompleteClient";
import { resolveMemberLabSession } from "@/lib/memberLabSession";

export default async function BookingCompletePage({
  searchParams,
}: {
  searchParams: {
    storeName?: string;
    date?: string;
    startAt?: string;
    endAt?: string;
    memberName?: string;
    memberId?: string;
    reservationId?: string;
    sessionType?: string;
    lab?: string;
  };
}) {
  const session = await resolveMemberLabSession();
  return <BookingCompleteClient searchParams={searchParams} initialLab={session.lab || searchParams.lab === "1"} />;
}
