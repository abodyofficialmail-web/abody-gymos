/**
 * 公式LINEのリッチメニューを、このリポジトリのファイルで取得・反映する。
 *
 *   node --import tsx scripts/line-rich-menu.mjs list --channel=ueno
 *   node --import tsx scripts/line-rich-menu.mjs pull --channel=ueno
 *   node --import tsx scripts/line-rich-menu.mjs push --channel=ueno --menu=立地
 *
 * チャネル: trial-ueno / trial-ebisu / trial-shinjuku / trial-sakuragicho / trial-fukuoka / ueno / shinjuku / sakuragicho / fukuoka / ebisu
 * 会員用トークンは再発行しない。ファイルは line-rich-menus/<channel>/<メニュー名>/ に置く。
 */
import fs from "fs";
import path from "path";
import { RICH_MENU_CHANNELS, actionSummary, menuFolderName, richMenuCreateBody, validateRichMenu } from "../src/lib/lineRichMenuFile.ts";

const ROOT = path.join(process.cwd(), "line-rich-menus");

function loadEnvFile(name) {
  const filePath = path.join(process.cwd(), name);
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, "utf8").split("\n")) {
    const text = line.trim();
    if (!text || text.startsWith("#") || !text.includes("=")) continue;
    const index = text.indexOf("=");
    const key = text.slice(0, index).trim();
    if (process.env[key]) continue;
    let value = text.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function arg(name) {
  const hit = process.argv.find((item) => item.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : "";
}

function channelConfig() {
  const key = arg("channel");
  const config = RICH_MENU_CHANNELS[key];
  if (!config) {
    throw new Error(`--channel= は ${Object.keys(RICH_MENU_CHANNELS).join(" / ")} です。`);
  }
  const token = String(process.env[config.tokenEnv] ?? "").trim();
  if (!token) throw new Error(`${config.label}のトークンがありません。会員用のトークンは再発行しないでください。`);
  return { key, ...config, token };
}

async function lineJson(token, url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body && typeof options.body === "string" ? { "Content-Type": "application/json" } : {}),
      ...(options.headers ?? {}),
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error(body.message || `LINE ${response.status}`);
  return body;
}

function menuDir(channel, folder) {
  return path.join(ROOT, channel, folder);
}

async function listMenus(token) {
  const [menus, aliases, linked] = await Promise.all([
    lineJson(token, "https://api.line.me/v2/bot/richmenu/list"),
    lineJson(token, "https://api.line.me/v2/bot/richmenu/alias/list").catch(() => ({ aliases: [] })),
    lineJson(token, "https://api.line.me/v2/bot/user/all/richmenu").catch(() => ({})),
  ]);
  return {
    richmenus: menus.richmenus ?? [],
    aliases: aliases.aliases ?? [],
    defaultId: linked.richMenuId ?? "",
  };
}

function printMenus(snapshot) {
  if (snapshot.richmenus.length === 0) {
    console.log("リッチメニューはありません。");
    return;
  }
  for (const menu of snapshot.richmenus) {
    const aliasIds = snapshot.aliases.filter((alias) => alias.richMenuId === menu.richMenuId).map((alias) => alias.richMenuAliasId);
    console.log(`- ${menu.name}`);
    console.log(`  トーク欄: ${menu.chatBarText}`);
    console.log(`  サイズ: ${menu.size.width}x${menu.size.height}`);
    console.log(`  初期表示: ${menu.richMenuId === snapshot.defaultId ? "はい" : "いいえ"}`);
    if (aliasIds.length) console.log(`  切替名: ${aliasIds.join(", ")}`);
    for (const [index, area] of menu.areas.entries()) {
      console.log(`  領域${index + 1}: ${actionSummary(area.action)}`);
    }
  }
}

async function pull(config) {
  const snapshot = await listMenus(config.token);
  const channelDir = path.join(ROOT, config.key);
  fs.rmSync(channelDir, { recursive: true, force: true });
  fs.mkdirSync(channelDir, { recursive: true });
  const used = new Set();
  for (const menu of snapshot.richmenus) {
    const folder = menuFolderName(menu.name, used);
    const dir = menuDir(config.key, folder);
    fs.mkdirSync(dir, { recursive: true });
    const imageResponse = await fetch(`https://api-data.line.me/v2/bot/richmenu/${menu.richMenuId}/content`, {
      headers: { Authorization: `Bearer ${config.token}` },
    });
    if (!imageResponse.ok) throw new Error(`${menu.name} の画像を取得できませんでした。`);
    const type = imageResponse.headers.get("content-type") ?? "";
    const ext = type.includes("png") ? "png" : "jpg";
    const imageName = `image.${ext}`;
    fs.writeFileSync(path.join(dir, imageName), Buffer.from(await imageResponse.arrayBuffer()));
    const aliases = snapshot.aliases.filter((alias) => alias.richMenuId === menu.richMenuId).map((alias) => alias.richMenuAliasId);
    fs.writeFileSync(
      path.join(dir, "menu.json"),
      `${JSON.stringify(
        {
          richMenuId: menu.richMenuId,
          name: menu.name,
          chatBarText: menu.chatBarText,
          selected: menu.selected,
          size: menu.size,
          areas: menu.areas,
          image: imageName,
          aliases,
          isDefault: menu.richMenuId === snapshot.defaultId,
        },
        null,
        2
      )}\n`
    );
    console.log(`保存: line-rich-menus/${config.key}/${folder}`);
  }
  if (snapshot.richmenus.length === 0) console.log("リッチメニューはありません。");
}

async function push(config) {
  const folder = arg("menu");
  if (!folder) throw new Error("--menu=メニュー名 を指定してください。");
  const dir = menuDir(config.key, folder);
  const menu = JSON.parse(fs.readFileSync(path.join(dir, "menu.json"), "utf8"));
  const errors = validateRichMenu(menu);
  const imagePath = path.join(dir, String(menu.image ?? ""));
  if (!menu.image || !fs.existsSync(imagePath)) errors.push("image の画像ファイルがありません。");
  if (errors.length) throw new Error(errors.join("\n"));

  const created = await lineJson(config.token, "https://api.line.me/v2/bot/richmenu", {
    method: "POST",
    body: JSON.stringify(richMenuCreateBody(menu)),
  });
  const richMenuId = created.richMenuId;
  const image = fs.readFileSync(imagePath);
  const contentType = imagePath.endsWith(".png") ? "image/png" : "image/jpeg";
  const uploaded = await fetch(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": contentType },
    body: image,
  });
  if (!uploaded.ok) {
    await fetch(`https://api.line.me/v2/bot/richmenu/${richMenuId}`, { method: "DELETE", headers: { Authorization: `Bearer ${config.token}` } });
    throw new Error("画像を設定できませんでした。");
  }
  for (const aliasId of menu.aliases ?? []) {
    await lineJson(config.token, `https://api.line.me/v2/bot/richmenu/alias/${aliasId}`, {
      method: "POST",
      body: JSON.stringify({ richMenuId }),
    });
  }
  if (menu.isDefault) {
    await lineJson(config.token, `https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`, { method: "POST" });
  }
  const previousId = String(menu.richMenuId ?? "");
  if (previousId && previousId !== richMenuId) {
    await fetch(`https://api.line.me/v2/bot/richmenu/${previousId}`, { method: "DELETE", headers: { Authorization: `Bearer ${config.token}` } });
  }
  menu.richMenuId = richMenuId;
  fs.writeFileSync(path.join(dir, "menu.json"), `${JSON.stringify(menu, null, 2)}\n`);
  console.log(`反映: ${menu.name}`);
}

async function main() {
  loadEnvFile(".env.production.local");
  loadEnvFile(".env.local");
  const command = process.argv[2];
  const config = channelConfig();
  if (command === "list") {
    printMenus(await listMenus(config.token));
    return;
  }
  if (command === "pull") {
    await pull(config);
    return;
  }
  if (command === "push") {
    await push(config);
    return;
  }
  throw new Error("list / pull / push のいずれかを指定してください。");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
