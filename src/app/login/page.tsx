import LoginPageClient from "./LoginPageClient";
import { LabTheme } from "@/components/member/lab/LabChrome";
import { shouldUseLabChrome } from "@/lib/memberLabSession";

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: { from?: string; reason?: string; next?: string; lab?: string };
}) {
  const lab = searchParams?.lab === "1" || (await shouldUseLabChrome());
  return (
    <>
      {lab ? <LabTheme /> : null}
      <LoginPageClient searchParams={searchParams} lab={lab} />
    </>
  );
}
