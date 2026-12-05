import fs from "fs";
import path from "path";
import { LINE_RICH_MENU_CHANNELS, type LineRichMenuChannel, publishRichMenu, type StoredRichMenu } from "@/lib/lineRichMenuRemote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** リポジトリに置いたリッチメニューを、本番のトークンでLINEへ載せる。 */
export async function GET() {
  const root = path.join(process.cwd(), "line-rich-menus");
  if (!fs.existsSync(root)) return Response.json({ ok: true, applied: [] });
  const applied = [];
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
  return Response.json({ ok: true, applied });
}
