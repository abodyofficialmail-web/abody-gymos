import { DashboardShell } from "../_components/DashboardShell";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { groupTrialBookingRows, type TrialBookingRow } from "@/lib/trialBookingInbox";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export default async function TrialBookingsPage() {
  let cards: ReturnType<typeof groupTrialBookingRows> = [];
  let error = "";
  try {
    const supabase = createSupabaseServiceClient();
    const { data, error: queryError } = await supabase
      .from("reservations")
      .select("id, guest_name, start_at, end_at, status, notes, blocks_capacity, created_at, store_id")
      .ilike("notes", "*created_from=trial_line_ueno*")
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(300);
    if (queryError) {
      error = "体験予約を読み込めませんでした。";
    } else {
      const rows = (data ?? []) as TrialBookingRow[];
      const storeIds = [...new Set(rows.map((row) => row.store_id).filter(Boolean))];
      const stores = storeIds.length
        ? await supabase.from("stores").select("id, name").in("id", storeIds)
        : { data: [] as Array<{ id: string; name: string }> };
      const names = new Map((stores.data ?? []).map((store) => [store.id, store.name]));
      cards = groupTrialBookingRows(rows, names);
    }
  } catch {
    error = "体験予約を読み込めませんでした。";
  }

  return (
    <DashboardShell title="体験予約" wide>
      <div className="space-y-4">
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">LINEから届いた体験予約</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            上野店の体験フォームで送信された第1希望から第3希望です。枠はまだ押さえていません。
          </p>
          <a href="/admin/dashboard/trial-bookings" className="mt-3 inline-flex text-sm font-bold text-slate-700 underline">
            最新の状態にする
          </a>
        </section>
        {error ? <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-800">{error}</p> : null}
        {!error && cards.length === 0 ? (
          <p className="rounded-2xl bg-white px-5 py-8 text-sm text-slate-600 shadow-sm">まだ体験予約の送信はありません。</p>
        ) : null}
        {cards.map((card) => (
          <article key={card.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{card.name}</h3>
                <p className="mt-1 text-sm text-slate-600">
                  {card.phone || "電話番号なし"}　{card.kind}
                </p>
              </div>
              <span
                className={
                  card.held
                    ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-900"
                    : "rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-950"
                }
              >
                {card.held ? "枠を確保済み" : "未確定"}
              </span>
            </div>
            <ol className="mt-4 space-y-2">
              {card.choices.map((choice) => (
                <li key={`${card.id}-${choice.rank}`} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-bold text-slate-500">第{choice.rank}希望</span>
                  <span className="font-bold text-slate-900">{choice.label}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-slate-500">
              {card.storeName}店　受付 {card.receivedLabel}
            </p>
          </article>
        ))}
      </div>
    </DashboardShell>
  );
}
