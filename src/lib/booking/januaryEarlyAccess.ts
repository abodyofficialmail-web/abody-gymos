/**
 * 2027年1月の予約公開。
 *
 * 東京4店舗の1月シフトは、2026-12-27 12:00（日本時間）までは下書き。
 * 指定した会員だけが、2026-12-25 12:30 からその下書きを予約できる。
 * 2026-12-27 12:00 以降は全員に開く。福岡店のシフトは対象外。
 */

export const JANUARY_BOOKING_MONTH = "2027-01";
export const JANUARY_EARLY_AT_ISO = "2026-12-25T12:30:00+09:00";
export const JANUARY_PUBLIC_AT_ISO = "2026-12-27T12:00:00+09:00";
export const JANUARY_EARLY_AT_MS = Date.parse(JANUARY_EARLY_AT_ISO);
export const JANUARY_PUBLIC_AT_MS = Date.parse(JANUARY_PUBLIC_AT_ISO);

export const TOKYO_JANUARY_STORES = ["恵比寿", "上野", "新宿", "桜木町"] as const;
const TOKYO_STORE_SET = new Set<string>(TOKYO_JANUARY_STORES);

/** 送付名簿の72名。福岡店の会員も含める。 */
export const JANUARY_EARLY_ACCESS_CODES = [
  "EBI027",
  "EBI031",
  "FUK001",
  "FUK006",
  "FUK007",
  "FUK009",
  "FUK010",
  "SAK053",
  "SAK067",
  "SHI003",
  "SHI020",
  "SHI023",
  "SHI032",
  "UEN014",
  "UEN027",
  "UEN050",
  "UEN054",
  "ZAI001",
  "UEN034",
  "UEN038",
  "SAK060",
  "SHI027",
  "UEN013",
  "UEN026",
  "SHI037",
  "UEN033",
  "UEN062",
  "UEN067",
  "SHI022",
  "SAK008",
  "UEN006",
  "UEN068",
  "SAK044",
  "SHI001",
  "SAK059",
  "UEN001",
  "SHI018",
  "UEN039",
  "SAK062",
  "SAK066",
  "SHI028",
  "SHI033",
  "EBI009",
  "EBI004",
  "ON001",
  "SAK057",
  "UEN058",
  "SAK065",
  "SHI030",
  "UEN040",
  "EBI005",
  "EBI010",
  "EBI025",
  "SAK017",
  "SAK064",
  "SHI036",
  "UEN051",
  "EBI006",
  "SAK070",
  "SHI024",
  "UEN002",
  "UEN049",
  "SHI005",
  "EBI008",
  "SAK018",
  "SAK063",
  "SHI034",
  "UEN012",
  "EBI012",
  "EBI029",
  "SAK027",
  "UEN066",
] as const;

const CODE_SET = new Set<string>(JANUARY_EARLY_ACCESS_CODES);

export type JanuaryBookingPhase = "hidden" | "early" | "public";

export function januaryBookingPhase(now: Date): JanuaryBookingPhase {
  const ms = now.getTime();
  if (
    !Number.isFinite(ms) ||
    !Number.isFinite(JANUARY_EARLY_AT_MS) ||
    !Number.isFinite(JANUARY_PUBLIC_AT_MS) ||
    ms < JANUARY_EARLY_AT_MS
  ) {
    return "hidden";
  }
  if (ms < JANUARY_PUBLIC_AT_MS) return "early";
  return "public";
}

export function isJanuaryBookingMonth(ymdOrMonth: string): boolean {
  return ymdOrMonth === JANUARY_BOOKING_MONTH || ymdOrMonth.startsWith(`${JANUARY_BOOKING_MONTH}-`);
}

export function isTokyoJanuaryStore(storeName: string | null | undefined): boolean {
  return TOKYO_STORE_SET.has(String(storeName ?? "").trim());
}

export function isJanuaryEarlyAccessCode(memberCode: string | null | undefined): boolean {
  return CODE_SET.has(String(memberCode ?? "").trim());
}

type QueryClient = {
  from: (table: string) => any;
};

export async function memberHasJanuaryEarlyAccess(
  supabase: QueryClient,
  memberId: string | null | undefined,
): Promise<boolean> {
  if (!memberId) return false;
  const { data, error } = await supabase.from("members").select("member_code").eq("id", memberId).maybeSingle();
  if (error || !data) return false;
  return isJanuaryEarlyAccessCode((data as { member_code?: string | null }).member_code);
}

export async function shouldIncludeJanuaryDrafts(params: {
  supabase: QueryClient;
  storeName: string | null | undefined;
  ymdOrMonth: string;
  memberId: string | null | undefined;
  now?: Date;
}): Promise<boolean> {
  if (!isTokyoJanuaryStore(params.storeName)) return false;
  if (!isJanuaryBookingMonth(params.ymdOrMonth)) return false;
  const phase = januaryBookingPhase(params.now ?? new Date());
  if (phase === "hidden") return false;
  if (phase === "public") return true;
  return memberHasJanuaryEarlyAccess(params.supabase, params.memberId);
}

export async function januaryBookingOpenForMember(params: {
  supabase: QueryClient;
  storeId: string;
  storeName?: string | null;
  ymd: string;
  memberId: string | null | undefined;
  now?: Date;
}): Promise<boolean> {
  if (!isJanuaryBookingMonth(params.ymd)) return true;
  let storeName = params.storeName;
  if (!storeName) {
    const { data, error } = await params.supabase.from("stores").select("name").eq("id", params.storeId).maybeSingle();
    if (error || !data) return false;
    storeName = String((data as { name?: string | null }).name ?? "");
  }
  if (!isTokyoJanuaryStore(storeName)) return true;
  const phase = januaryBookingPhase(params.now ?? new Date());
  if (phase === "hidden") return false;
  if (phase === "public") return true;
  return memberHasJanuaryEarlyAccess(params.supabase, params.memberId);
}
