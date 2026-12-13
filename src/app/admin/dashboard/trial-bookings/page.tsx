import { TRIAL_LINE_CHANNEL_KEYS, trialLineSourceTag } from "@/lib/lineTrialChannel";
import { DashboardShell } from "../_components/DashboardShell";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { groupTrialBookingRows, type TrialBookingRow } from "@/lib/trialBookingInbox";
import { TrialBookingConfirmForm } from "./confirmForm";
import { TrialBookingOfferButton } from "./offerForm";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

type TrainerOption = { id: string; label: string };

export default async function TrialBookingsPage() {
  let cards: ReturnType<typeof groupTrialBookingRows> = [];
  let trainers: TrainerOption[] = [];
  let error = "";
  try {
    const supabase = createSupabaseServiceClient();
    const { data, error: queryError } = await supabase
      .from("reservations")
      .select("id, guest_name, start_at, end_at, status, notes, blocks_capacity, trainer_id, created_at, store_id")
      .or(TRIAL_LINE_CHANNEL_KEYS.map((key) => `notes.ilike.*created_from=${trialLineSourceTag(key)}*`).join(","))
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(300);
    const trainerList = await supabase
      .from("trainers")
      .select("id, display_name, store_id, is_active")
      .eq("is_active", true)
      .order("display_name", { ascending: true });
    if (queryError) {
      error = "体験予約を読み込めませんでした。";
    } else {
      const rows = (data ?? []) as TrialBookingRow[];
      const activeTrainers = trainerList.data ?? [];
      const storeIds = [
        ...new Set([...rows.map((row) => row.store_id), ...activeTrainers.map((trainer) => trainer.store_id)].filter(Boolean)),
      ];
      const trainerIds = [...new Set(rows.map((row) => row.trainer_id).filter(Boolean))] as string[];
      const [stores, assigned] = await Promise.all([
        storeIds.length
          ? supabase.from("stores").select("id, name").in("id", storeIds)
          : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
        trainerIds.length
          ? supabase.from("trainers").select("id, display_name").in("id", trainerIds)
          : Promise.resolve({ data: [] as Array<{ id: string; display_name: string }> }),
      ]);
      const storeNames = new Map((stores.data ?? []).map((store) => [store.id, store.name]));
      const trainerNames = new Map((assigned.data ?? []).map((trainer) => [trainer.id, trainer.display_name]));
      cards = groupTrialBookingRows(rows, storeNames, trainerNames);
      trainers = activeTrainers.map((trainer) => {
        const storeName = storeNames.get(trainer.store_id);
        const name = String(trainer.display_name ?? "").trim() || "名前なし";
        return { id: trainer.id, label: storeName ? `${name}（${storeName}）` : name };
      });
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
            希望どおり確定するか、日程調整を提案できます。提案は希望日の空いている60分をカードで送り、相手が確定するとその時間で予約が入ります。インスタからの予約は電話番号で連絡します。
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
                <h3 className="text-lg font-bold text-slate-900">
                  {card.name}
                  {card.via === "instagram" ? <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-900">インスタ</span> : null}
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  {card.phone || "電話番号なし"}
                  {card.email ? `　${card.email}` : ""}　{card.kind}
                </p>
              </div>
              <span
                className={
                  card.held
                    ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-900"
                    : "rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-950"
                }
              >
                {card.held ? "確定済み" : "未確定"}
              </span>
            </div>
            <ol className="mt-4 space-y-2">
              {card.choices.map((choice) => (
                <li key={choice.reservationId} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-bold text-slate-500">{choice.held ? "確定" : `第${choice.rank}希望`}</span>
                  <span className="font-bold text-slate-900">{choice.label}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-slate-500">
              {card.storeName}店　受付 {card.receivedLabel}
              {card.trainerName ? `　担当 ${card.trainerName}` : ""}
            </p>
            {card.via === "line" && card.choices[0] ? <TrialBookingOfferButton reservationId={card.choices[0].reservationId} /> : null}
            {card.held ? null : <TrialBookingConfirmForm choices={card.choices} trainers={trainers} contact={card.via === "instagram" ? "phone" : "line"} />}
          </article>
        ))}
      </div>
    </DashboardShell>
  );
}
