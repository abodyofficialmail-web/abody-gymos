import { Activity, Calendar, ClipboardList, Home, User } from "lucide-react";
import Link from "next/link";

const ITEMS = [
  { id: "home", label: "ホーム", href: "/member", icon: Home },
  { id: "reservations", label: "予約", href: "/member/reservations", icon: Calendar },
  { id: "karte", label: "カルテ", href: "/member?tab=karte", icon: ClipboardList },
  { id: "body", label: "身体分析", href: "/member?tab=body", icon: Activity },
  { id: "me", label: "マイ情報", href: "/member?tab=me", icon: User },
] as const;

export function LabBottomNav({ active }: { active: (typeof ITEMS)[number]["id"] }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#30454E] bg-[#0E1922]/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex max-w-md">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const on = item.id === active;
          return (
            <Link
              key={item.id}
              href={item.href}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                on ? "text-[#48E5B5]" : "text-[#91A6B0]"
              }`}
            >
              <Icon size={20} strokeWidth={on ? 2.4 : 1.8} />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
