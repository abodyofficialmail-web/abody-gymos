import MemberPageClient from "./MemberPageClient";
import { resolveMemberLabSession } from "@/lib/memberLabSession";

export default async function MemberPage({
  searchParams,
}: {
  searchParams?: { classic?: string; tab?: string };
}) {
  const session = await resolveMemberLabSession();
  return (
    <MemberPageClient
      initialLab={session.lab}
      initialClassic={searchParams?.classic === "1"}
      initialTab={searchParams?.tab ?? null}
      phase1Pilot={session.phase1Pilot}
    />
  );
}
