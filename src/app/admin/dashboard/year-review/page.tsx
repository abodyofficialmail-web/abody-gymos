import { DashboardShell } from "../_components/DashboardShell";
import { YearReviewListClient } from "./yearReviewListClient";

export default function YearReviewDashboardPage() {
  return (
    <DashboardShell title="2027年の目標">
      <YearReviewListClient />
    </DashboardShell>
  );
}
