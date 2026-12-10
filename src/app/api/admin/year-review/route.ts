import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { signGoalPhotoUrls } from "@/lib/goalHearingPhotos";
import { parseYearReviewKarteContent, isYearReviewKarteContent } from "@/lib/yearReview2027";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function createFreshSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY が未設定です。");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
  });
}

const STORE_ORDER = ["上野", "新宿", "恵比寿", "桜木町", "福岡"];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

type NoteRow = { id: string; member_id: string; created_at: string; content: string };

async function fetchYearReviewNotes(supabase: ReturnType<typeof createFreshSupabase>) {
  const pageSize = 1000;
  const notes: NoteRow[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("client_notes")
      .select("id, member_id, created_at, content")
      .ilike("content", "%【2027年の目標アンケート%")
      .order("created_at", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    notes.push(...((data ?? []) as NoteRow[]));
    if (!data || data.length < pageSize) break;
  }
  const latest = new Map<string, NoteRow>();
  for (const note of notes) {
    if (!isYearReviewKarteContent(note.content)) continue;
    latest.set(note.member_id, note);
  }
  return [...latest.values()];
}

export async function GET() {
  try {
    const supabase = createFreshSupabase();
    const notes = await fetchYearReviewNotes(supabase);
    const ids = notes.map((note) => note.member_id);
    const members: Array<{
      id: string;
      member_code: string;
      name: string | null;
      display_name: string | null;
      store_id: string | null;
    }> = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await supabase
        .from("members")
        .select("id, member_code, name, display_name, store_id")
        .in("id", ids.slice(i, i + 100));
      if (error) return json({ error: "会員の取得に失敗しました", detail: error.message }, 500);
      for (const row of data ?? []) {
        members.push({
          id: row.id,
          member_code: row.member_code,
          name: row.name ?? null,
          display_name: row.display_name ?? null,
          store_id: row.store_id ?? null,
        });
      }
    }
    const storeIds = [...new Set(members.map((member) => member.store_id).filter(Boolean))] as string[];
    const stores = new Map<string, string>();
    if (storeIds.length > 0) {
      const { data, error } = await supabase.from("stores").select("id, name").in("id", storeIds);
      if (error) return json({ error: "店舗の取得に失敗しました", detail: error.message }, 500);
      for (const store of data ?? []) stores.set(store.id, store.name ?? "");
    }
    const memberById = new Map(members.map((member) => [member.id, member]));

    const responses = [];
    for (const note of notes) {
      const member = memberById.get(note.member_id);
      if (!member) continue;
      const name = member.display_name || member.name || "";
      if (name.includes("テスト")) continue;
      const parsed = parseYearReviewKarteContent(note.content);
      const sections = parsed.sections.filter(
        (section) => section.body && section.body !== "（未回答）" && !(section.title === "目標イメージ写真" && section.body === "なし")
      );
      let photoUrl: string | null = null;
      if (parsed.photoPath) {
        const photos = await signGoalPhotoUrls(supabase, [parsed.photoPath]);
        photoUrl = photos[0]?.url ?? null;
      }
      responses.push({
        id: note.id,
        member_id: member.id,
        member_code: member.member_code,
        name,
        store_name: member.store_id ? stores.get(member.store_id) ?? "" : "",
        created_at: note.created_at,
        sections,
        photo_url: photoUrl,
      });
    }

    const storeRank = (name: string) => {
      const index = STORE_ORDER.indexOf(name);
      return index < 0 ? STORE_ORDER.length : index;
    };
    responses.sort((a, b) => {
      const storeDiff = storeRank(a.store_name) - storeRank(b.store_name);
      if (storeDiff !== 0) return storeDiff;
      return a.member_code.localeCompare(b.member_code, "ja");
    });

    return json({ responses });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: "取得中にエラーが発生しました", detail: message }, 500);
  }
}
