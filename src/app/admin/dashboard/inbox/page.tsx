import { DashboardShell } from "@/app/admin/dashboard/_components/DashboardShell";
import { SupportInboxClient } from "@/components/admin/support/SupportInboxClient";

export default function SupportInboxPage() {
  return (
    <DashboardShell title="相談受信箱" wide>
      <SupportInboxClient />
    </DashboardShell>
  );
}
