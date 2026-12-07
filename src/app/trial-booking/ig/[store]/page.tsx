import { trialIgStore } from "@/lib/lineTrialChannel";
import { BookingForm } from "../../bookingForm";

export const dynamic = "force-dynamic";

export default function InstagramTrialBookingPage({ params }: { params: { store?: string } }) {
  const store = trialIgStore(params.store);
  if (!store) {
    return (
      <main style={{ minHeight: "100vh", background: "#fff", color: "#2a211c", padding: "48px 20px", fontSize: 15, lineHeight: 1.7 }}>
        このリンクは無効です。
      </main>
    );
  }
  return (
    <BookingForm
      userId=""
      encoded=""
      sig=""
      channelKey={store.key}
      storeName={store.storeName}
      contact="phone"
      storeSlug={store.slug}
    />
  );
}
