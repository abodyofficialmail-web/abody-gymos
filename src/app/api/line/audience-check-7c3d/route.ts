import { lineAccessTokenForChannelKey, storeNameForLineChannelKey, type LineChannelKey } from "@/lib/lineChannel";
import { getTrialLineChannelConfigs } from "@/lib/lineTrialChannel";

export const runtime = "nodejs";
export const maxDuration = 60;

const MEMBER_KEYS: LineChannelKey[] = ["default", "ueno", "sakuragicho", "shinjuku", "fukuoka"];

type AudienceRow = {
  description: string;
  type: string;
  status: string;
  count: number | null;
  route: string;
};

async function lineGet(token: string, path: string) {
  const res = await fetch(`https://api.line.me${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { ok: res.ok, status: res.status, body };
}

async function readAccount(token: string) {
  const info = await lineGet(token, "/v2/bot/info");
  const followers = await lineGet(token, "/v2/bot/insight/followers?date=20261209");
  const audiences: AudienceRow[] = [];
  let audienceError = "";
  for (let page = 1; page <= 5; page += 1) {
    const listed = await lineGet(token, `/v2/bot/audienceGroup/list?page=${page}&size=40`);
    if (!listed.ok) {
      audienceError = `${listed.status} ${String(listed.body?.message ?? "")}`.slice(0, 120);
      break;
    }
    const groups = Array.isArray(listed.body?.audienceGroups) ? listed.body.audienceGroups : [];
    for (const group of groups) {
      const row = group as Record<string, unknown>;
      audiences.push({
        description: String(row.description ?? "").slice(0, 80),
        type: String(row.type ?? ""),
        status: String(row.status ?? ""),
        count: typeof row.audienceCount === "number" ? row.audienceCount : null,
        route: String(row.createRoute ?? ""),
      });
    }
    if (listed.body?.hasNextPage !== true) break;
  }
  const reach = followers.body ?? {};
  return {
    name: info.ok ? String(info.body?.displayName ?? "") : "",
    infoError: info.ok ? "" : `${info.status}`,
    followers: typeof reach.followers === "number" ? reach.followers : null,
    targeted: typeof reach.targetedReaches === "number" ? reach.targetedReaches : null,
    blocks: typeof reach.blocks === "number" ? reach.blocks : null,
    followerStatus: String(reach.status ?? ""),
    audienceError,
    audiences,
  };
}

export async function POST() {
  const accounts = [];
  for (const key of MEMBER_KEYS) {
    const token = lineAccessTokenForChannelKey(key);
    accounts.push({
      store: storeNameForLineChannelKey(key),
      kind: "会員",
      ...(token ? await readAccount(token) : { missing: true }),
    });
  }
  for (const channel of getTrialLineChannelConfigs()) {
    const token = String(channel.token ?? "").trim();
    accounts.push({
      store: channel.storeName,
      kind: "体験",
      ...(token ? await readAccount(token) : { missing: true }),
    });
  }
  return Response.json({ ok: true, accounts });
}
