import fs from "fs";
import path from "path";
import { quietTrialBookingTap } from "@/lib/lineRichMenuFile";
import {
  LINE_RICH_MENU_CHANNELS,
  type LineRichMenuChannel,
  downloadRichMenuImage,
  listRemoteRichMenus,
  publishRichMenu,
  type StoredRichMenu,
} from "@/lib/lineRichMenuRemote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** リポジトリに置いたリッチメニューを、本番のトークンでLINEへ載せる。 */
export async function GET() {
  const applied = [];
  const root = path.join(process.cwd(), "line-rich-menus");
  if (fs.existsSync(root)) {
  for (const channel of fs.readdirSync(root)) {
    if (!(channel in LINE_RICH_MENU_CHANNELS)) continue;
    const key = channel as LineRichMenuChannel;
    const token = String(process.env[LINE_RICH_MENU_CHANNELS[key].tokenEnv] ?? "").trim();
    if (!token) {
      applied.push({ channel, status: "トークンがありません。" });
      continue;
    }
    const channelDir = path.join(root, channel);
    for (const folder of fs.readdirSync(channelDir)) {
      const dir = path.join(channelDir, folder);
      if (!fs.existsSync(path.join(dir, "menu.json"))) continue;
      try {
        const menu = JSON.parse(fs.readFileSync(path.join(dir, "menu.json"), "utf8")) as StoredRichMenu;
        const image = fs.readFileSync(path.join(dir, menu.image));
        const result = await publishRichMenu(token, menu, image);
        applied.push({ channel, folder, status: result.unchanged ? "変更なし" : "反映しました" });
      } catch (error) {
        applied.push({ channel, folder, status: error instanceof Error ? error.message : "反映できませんでした。" });
      }
    }
  }
  }
  for (const channel of Object.keys(LINE_RICH_MENU_CHANNELS) as LineRichMenuChannel[]) {
    const token = String(process.env[LINE_RICH_MENU_CHANNELS[channel].tokenEnv] ?? "").trim();
    if (!token) continue;
    try {
      const remote = await listRemoteRichMenus(token);
      let changedCount = 0;
      for (const menu of remote.menus) {
        const areas = (menu.areas ?? []).map((area) => ({ ...area, action: quietTrialBookingTap(area.action) }));
        const changed = areas.some((area, index) => area.action !== menu.areas[index]?.action);
        if (!changed) continue;
        if (!channel.startsWith("trial-")) {
          applied.push({ channel, folder: menu.name, status: "文章あり" });
          changedCount += 1;
          continue;
        }
        const image = await downloadRichMenuImage(token, menu.richMenuId);
        const result = await publishRichMenu(
          token,
          {
            ...menu,
            areas,
            image: image.fileName,
            aliases: remote.aliases.filter((alias) => alias.richMenuId === menu.richMenuId).map((alias) => alias.richMenuAliasId),
            isDefault: menu.richMenuId === remote.defaultId,
          },
          image.bytes
        );
        applied.push({ channel, folder: menu.name, status: result.unchanged ? "変更なし" : "タップ文章を消しました" });
        changedCount += 1;
      }
      if (changedCount === 0) applied.push({ channel, status: `対象なし ${remote.menus.length}${remote.defaultId ? " 初期あり" : ""}` });
    } catch (error) {
      applied.push({ channel, folder: "", status: error instanceof Error ? error.message : "反映できませんでした。" });
    }
  }
  return Response.json({ ok: true, applied });
}
