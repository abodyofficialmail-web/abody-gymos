import { LabSplash } from "@/components/member/lab/LabChrome";
import { shouldUseLabChrome } from "@/lib/memberLabSession";

export default async function BookingLoading() {
  if (!(await shouldUseLabChrome())) return null;
  return <LabSplash />;
}
