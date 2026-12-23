import BookingPageClient from "./BookingPageClient";
import { resolveMemberLabSession } from "@/lib/memberLabSession";

export default async function BookingPage() {
  const session = await resolveMemberLabSession();
  return <BookingPageClient initialLab={session.lab} />;
}
