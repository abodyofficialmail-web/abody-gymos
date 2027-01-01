import { requireMuseAuth } from "@/lib/museApiAuth";
import { museJson } from "@/lib/museApi";
import { LINE_RICH_MENU_CHANNELS, listRemoteRichMenus } from "@/lib/lineRichMenuRemote";
import { summarizeRichMenus } from "@/lib/museLineRichMenus";
import { actionSummary } from "@/lib/lineRichMenuFile";

export const dynamic = "force-dynamic";

/**
 * GET /api/muse/line-rich-menus
 * 店舗別（体験用LINE 5店舗＋会員用LINE 5店舗）の現在のリッチメニュー構成を読み取る。
 * 読み取り専用で、LINE側への作成・削除・反映は一切しない。
 * トークン未設定・取得失敗のチャネルは status で明示し、全体はエラーにしない。
 * トークン等の秘密情報は返さない。
 */
export async function GET(req: Request) {
  const auth = requireMuseAuth(req, "read");
  if (!auth.ok) return museJson({ ok: false, error: auth.error }, auth.status);

  const channels = await Promise.all(
    Object.entries(LINE_RICH_MENU_CHANNELS).map(async ([channel, config]) => {
      const token = String(process.env[config.tokenEnv] ?? "").trim();
      if (!token) {
        return { channel, label: config.label, status: "token_not_configured", default_rich_menu_id: null, menus: [] };
      }
      try {
        const { menus, aliases, defaultId } = await listRemoteRichMenus(token);
        return {
          channel,
          label: config.label,
          status: "ok",
          default_rich_menu_id: defaultId || null,
          menus: summarizeRichMenus({ menus, aliases, defaultId, actionSummary }),
        };
      } catch (e) {
        console.error("[muse-api] line-rich-menus channel error", channel, e);
        return { channel, label: config.label, status: "fetch_failed", default_rich_menu_id: null, menus: [] };
      }
    }),
  );

  return museJson({
    ok: true,
    notes: [
      "menus はLINEに現在登録されているリッチメニュー一覧。is_default が全ユーザー向けデフォルト",
      "areas[].action.summary はタップ時の動作概要（メッセージ/リンク/ポストバック/メニュー切替）",
      "status が token_not_configured / fetch_failed のチャネルは menus が空",
    ],
    channels,
  });
}
