import { menuFolderName } from "@/lib/lineRichMenuFile";
import { LINE_RICH_MENU_CHANNELS, downloadRichMenuImage, listRemoteRichMenus } from "@/lib/lineRichMenuRemote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** 今のリッチメニューをファイルに取り込むための一時経路。取り込み後は消す。 */
export async function GET() {
  const channels = [];
  for (const [key, config] of Object.entries(LINE_RICH_MENU_CHANNELS)) {
    const token = String(process.env[config.tokenEnv] ?? "").trim();
    if (!token) {
      channels.push({ channel: key, menus: [], error: "トークンがありません。" });
      continue;
    }
    try {
      const snapshot = await listRemoteRichMenus(token);
      const used = new Set<string>();
      const menus = [];
      for (const menu of snapshot.menus) {
        const image = await downloadRichMenuImage(token, menu.richMenuId);
        menus.push({
          folder: menuFolderName(menu.name, used),
          richMenuId: menu.richMenuId,
          name: menu.name,
          chatBarText: menu.chatBarText,
          selected: menu.selected,
          size: menu.size,
          areas: menu.areas,
          image: image.fileName,
          aliases: snapshot.aliases.filter((alias) => alias.richMenuId === menu.richMenuId).map((alias) => alias.richMenuAliasId),
          isDefault: menu.richMenuId === snapshot.defaultId,
          imageBase64: image.bytes.toString("base64"),
        });
      }
      channels.push({ channel: key, menus });
    } catch (error) {
      channels.push({ channel: key, menus: [], error: error instanceof Error ? error.message : "取得できませんでした。" });
    }
  }
  return Response.json({ channels });
}
