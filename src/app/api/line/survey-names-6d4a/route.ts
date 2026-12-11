import { lineAccessTokenForChannelKey, type LineChannelKey } from "@/lib/lineChannel";
import { getTrialLineChannelConfigs } from "@/lib/lineTrialChannel";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

const SINCE = "2026-12-10T11:15:00.000Z";
const MEMBER_STORE: Record<string, string> = {
  default: "恵比寿",
  ueno: "上野",
  sakuragicho: "桜木町",
  shinjuku: "新宿",
  fukuoka: "福岡",
};

const CONCERN: Record<string, string> = {
  d: "ダイエット",
  p: "姿勢・機能改善",
  h: "習慣化ができない",
  o: "その他",
};
const EXP: Record<string, string> = { "0": "ほとんどしていない", "1": "前はやっていた", "2": "今も続けている" };
const PERIOD: Record<string, string> = { "3m": "3ヶ月", "6m": "半年", "1y": "1年", more: "それ以上" };
const TRIGGER: Record<string, string> = {
  u: "受け放題",
  r: "個室",
  s: "ストレッチやピラティス",
  c: "キャンペーン",
  f: "知人",
};
const WHEN: Record<string, string> = { now: "すぐに", next: "来月", think: "検討中", try: "体験して決めたい" };
const STEP: Record<string, string> = {
  concern: "悩み",
  exp: "運動",
  period: "期間",
  trigger: "きっかけ",
  when: "検討状況",
  gender: "性別",
  done: "完了",
  other: "その他入力",
};

function jst(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

function decode(raw: string) {
  const body = raw.startsWith("TRIAL:") ? raw.slice("TRIAL:".length) : raw;
  const state: Record<string, string> = {};
  for (const part of body.split("&")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    state[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1));
  }
  return state;
}

function concernText(code: string, gender: string) {
  if (code === "b") return gender === "f" ? "筋力アップ" : gender === "m" ? "バルクアップ" : "バルクアップ・筋力アップ";
  return CONCERN[code] ?? code;
}

function join(map: Record<string, string>, raw: string | undefined, gender = "") {
  if (!raw) return "";
  return raw
    .split(".")
    .filter(Boolean)
    .map((code) => (map === CONCERN ? concernText(code, gender) : map[code] ?? code))
    .join("・");
}

async function profile(token: string, userId: string) {
  try {
    const res = await fetch(`https://api.line.me/v2/bot/profile/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return "";
    const body = (await res.json()) as { displayName?: string };
    return String(body.displayName ?? "");
  } catch {
    return "";
  }
}

export async function POST() {
  const supabase = createSupabaseServiceClient();
  const { data: sessions, error } = await supabase
    .from("line_sessions")
    .select("user_id,temp_member_code,created_at,updated_at")
    .gte("updated_at", SINCE)
    .like("temp_member_code", "TRIAL:%")
    .order("updated_at", { ascending: true })
    .limit(200);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });

  const rows = (sessions ?? []).filter((row) => !String(row.user_id).startsWith("bc"));
  const ids = rows.map((row) => row.user_id);
  const { data: members } = await supabase
    .from("members")
    .select("name,display_name,member_code,line_channel_key,line_user_id")
    .in("line_user_id", ids.length ? ids : ["__none__"]);
  const memberByLine = new Map<string, { name: string; code: string; store: string }[]>();
  for (const member of members ?? []) {
    const id = String(member.line_user_id ?? "");
    const list = memberByLine.get(id) ?? [];
    list.push({
      name: String(member.name || member.display_name || ""),
      code: String(member.member_code ?? ""),
      store: MEMBER_STORE[String(member.line_channel_key ?? "")] ?? String(member.line_channel_key ?? ""),
    });
    memberByLine.set(id, list);
  }

  const trials = getTrialLineChannelConfigs().filter((channel) => String(channel.token ?? "").trim());
  const memberTokens = (["default", "ueno", "sakuragicho", "shinjuku", "fukuoka"] as LineChannelKey[])
    .map((key) => ({ store: MEMBER_STORE[key], token: lineAccessTokenForChannelKey(key) ?? "" }))
    .filter((item) => item.token);

  async function namesFor(userId: string) {
    const trialHits = (
      await Promise.all(
        trials.map(async (channel) => ({
          store: channel.storeName,
          name: await profile(String(channel.token), userId),
        }))
      )
    ).filter((hit) => hit.name);
    if (trialHits.length) return { lineName: trialHits[0].name, lineStores: [...new Set(trialHits.map((hit) => hit.store))] };
    const memberHits = (
      await Promise.all(
        memberTokens.map(async (channel) => ({
          store: channel.store,
          name: await profile(channel.token, userId),
        }))
      )
    ).filter((hit) => hit.name);
    return {
      lineName: memberHits[0]?.name ?? "",
      lineStores: memberHits.length ? [...new Set(memberHits.map((hit) => `会員:${hit.store}`))] : [],
    };
  }

  const people = [];
  for (let i = 0; i < rows.length; i += 4) {
    const chunk = rows.slice(i, i + 4);
    people.push(
      ...(await Promise.all(
        chunk.map(async (row) => {
          const state = decode(String(row.temp_member_code ?? ""));
          const gender = state.g ?? "";
          const answered = Boolean(state.g || state.e || state.c || state.ot || state.p || state.t || state.w || (state.s && state.s !== "concern"));
          const named = await namesFor(row.user_id);
          return {
            at: jst(row.updated_at),
            started: jst(row.created_at),
            answered,
            lineName: named.lineName,
            lineStores: named.lineStores,
            members: memberByLine.get(row.user_id) ?? [],
            step: STEP[state.s ?? ""] ?? state.s ?? "",
            concern: join(CONCERN, state.c, gender),
            other: state.ot ?? "",
            exp: join(EXP, state.e),
            period: join(PERIOD, state.p),
            trigger: join(TRIGGER, state.t),
            when: join(WHEN, state.w),
            gender: gender === "m" ? "男性" : gender === "f" ? "女性" : "",
            formSent: state.s === "done" && (state.w === "now" || state.w === "think" || state.w === "try"),
          };
        })
      ))
    );
  }

  const { data: reservations } = await supabase
    .from("reservations")
    .select("store_id,guest_name,notes,status,start_at,created_at")
    .gte("created_at", SINCE)
    .ilike("notes", "%trial_line%")
    .order("created_at", { ascending: true })
    .limit(100);
  const { data: stores } = await supabase.from("stores").select("id,name");
  const storeName = new Map((stores ?? []).map((store) => [store.id, store.name]));
  const bookings = (reservations ?? []).map((row) => {
    const notes = String(row.notes ?? "");
    const kind = notes.split("|").find((part) => part.startsWith("kind="))?.slice(5) ?? "";
    const src = notes.split("|").find((part) => part.startsWith("created_from="))?.slice("created_from=".length) ?? "";
    return {
      at: jst(row.created_at),
      store: storeName.get(row.store_id) ?? "",
      guest: row.guest_name ?? "",
      kind,
      src,
      status: row.status,
      start: jst(row.start_at),
    };
  });

  return Response.json({ ok: true, people, bookings });
}
