import { createHash } from "crypto";
import { actionSummary, richMenuCreateBody, validateRichMenu } from "@/lib/lineRichMenuFile";

export const LINE_RICH_MENU_CHANNELS = {
  "trial-ueno": { tokenEnv: "LINE_TRIAL_CHANNEL_ACCESS_TOKEN_UENO", label: "上野の体験" },
  "trial-ebisu": { tokenEnv: "LINE_TRIAL_CHANNEL_ACCESS_TOKEN_EBISU", label: "恵比寿の体験" },
  "trial-shinjuku": { tokenEnv: "LINE_TRIAL_CHANNEL_ACCESS_TOKEN_SHINJUKU", label: "新宿の体験" },
  "trial-sakuragicho": { tokenEnv: "LINE_TRIAL_CHANNEL_ACCESS_TOKEN_SAKURAGICHO", label: "桜木町の体験" },
  "trial-fukuoka": { tokenEnv: "LINE_TRIAL_CHANNEL_ACCESS_TOKEN_FUKUOKA", label: "福岡の体験" },
  ueno: { tokenEnv: "LINE_CHANNEL_ACCESS_TOKEN_UENO", label: "上野の会員" },
  shinjuku: { tokenEnv: "LINE_CHANNEL_ACCESS_TOKEN_SHINJUKU", label: "新宿" },
  sakuragicho: { tokenEnv: "LINE_CHANNEL_ACCESS_TOKEN_SAKURAGICHO", label: "桜木町" },
  fukuoka: { tokenEnv: "LINE_CHANNEL_ACCESS_TOKEN_FUKUOKA", label: "福岡" },
  ebisu: { tokenEnv: "LINE_CHANNEL_ACCESS_TOKEN", label: "恵比寿" },
} as const;

export type LineRichMenuChannel = keyof typeof LINE_RICH_MENU_CHANNELS;

type RichMenuArea = {
  bounds: { x: number; y: number; width: number; height: number };
  action: { type: string; [key: string]: unknown };
};

export type StoredRichMenu = {
  richMenuId?: string;
  name: string;
  chatBarText: string;
  selected: boolean;
  size: { width: number; height: number };
  areas: RichMenuArea[];
  image: string;
  aliases: string[];
  isDefault: boolean;
};

type RemoteMenu = StoredRichMenu & { richMenuId: string };

export function cleanRichMenuName(name: string): string {
  return name.replace(/ \[[0-9a-f]{12}\]$/, "");
}

export function richMenuContentHash(menu: StoredRichMenu, image: Buffer): string {
  const body = richMenuCreateBody({ ...menu, name: cleanRichMenuName(menu.name) });
  return createHash("sha256").update(JSON.stringify(body)).update(image).digest("hex").slice(0, 12);
}

export function taggedRichMenuName(name: string, hash: string): string {
  return `${cleanRichMenuName(name)} [${hash}]`;
}

async function lineJson(token: string, url: string, options: { method?: string; body?: string } = {}) {
  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body,
  });
  const text = await response.text();
  const body = text ? (JSON.parse(text) as { message?: string; richMenuId?: string }) : {};
  if (!response.ok) throw new Error(body.message || `LINE ${response.status}`);
  return body;
}

export async function listRemoteRichMenus(token: string): Promise<{ menus: RemoteMenu[]; aliases: Array<{ richMenuAliasId: string; richMenuId: string }>; defaultId: string }> {
  const [menus, aliases, linked] = await Promise.all([
    lineJson(token, "https://api.line.me/v2/bot/richmenu/list"),
    lineJson(token, "https://api.line.me/v2/bot/richmenu/alias/list").catch(() => ({ aliases: [] })),
    lineJson(token, "https://api.line.me/v2/bot/user/all/richmenu").catch(() => ({})),
  ]);
  const aliasRows = (aliases as { aliases?: Array<{ richMenuAliasId: string; richMenuId: string }> }).aliases ?? [];
  const defaultId = String((linked as { richMenuId?: string }).richMenuId ?? "");
  const list = ((menus as { richmenus?: RemoteMenu[] }).richmenus ?? []).map((menu) => ({
    ...menu,
    name: cleanRichMenuName(menu.name),
  }));
  const known = new Set(list.map((menu) => menu.richMenuId));
  const extraIds = [defaultId, ...aliasRows.map((alias) => alias.richMenuId)].filter((id) => id && !known.has(id));
  for (const id of extraIds) {
    const menu = (await lineJson(token, `https://api.line.me/v2/bot/richmenu/${id}`)) as RemoteMenu;
    if (!menu?.richMenuId) continue;
    list.push({ ...menu, name: cleanRichMenuName(menu.name) });
    known.add(menu.richMenuId);
  }
  return { menus: list, aliases: aliasRows, defaultId };
}

export async function downloadRichMenuImage(token: string, richMenuId: string): Promise<{ bytes: Buffer; fileName: string }> {
  const response = await fetch(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error("画像を取得できませんでした。");
  const type = response.headers.get("content-type") ?? "";
  return { bytes: Buffer.from(await response.arrayBuffer()), fileName: type.includes("png") ? "image.png" : "image.jpg" };
}

export async function publishRichMenu(token: string, menu: StoredRichMenu, image: Buffer): Promise<{ richMenuId: string; unchanged: boolean }> {
  const errors = validateRichMenu({ ...menu, name: cleanRichMenuName(menu.name) });
  if (errors.length) throw new Error(errors.join("\n"));
  const hash = richMenuContentHash(menu, image);
  const tagged = taggedRichMenuName(menu.name, hash);
  const already = (await lineJson(token, "https://api.line.me/v2/bot/richmenu/list")) as { richmenus?: Array<{ richMenuId: string; name: string }> };
  const same = (already.richmenus ?? []).find((item) => item.name === tagged);
  if (same) return { richMenuId: same.richMenuId, unchanged: true };

  const created = await lineJson(token, "https://api.line.me/v2/bot/richmenu", {
    method: "POST",
    body: JSON.stringify(richMenuCreateBody({ ...menu, name: tagged })),
  });
  const richMenuId = String(created.richMenuId ?? "");
  const uploaded = await fetch(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": menu.image.endsWith(".png") ? "image/png" : "image/jpeg",
    },
    body: new Uint8Array(image),
  });
  if (!uploaded.ok) {
    await fetch(`https://api.line.me/v2/bot/richmenu/${richMenuId}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    throw new Error("画像を設定できませんでした。");
  }
  for (const aliasId of menu.aliases ?? []) {
    const moved = await fetch(`https://api.line.me/v2/bot/richmenu/alias/${aliasId}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ richMenuId }),
    });
    if (!moved.ok) {
      await lineJson(token, "https://api.line.me/v2/bot/richmenu/alias", {
        method: "POST",
        body: JSON.stringify({ richMenuAliasId: aliasId, richMenuId }),
      });
    }
  }
  if (menu.isDefault) {
    await lineJson(token, `https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`, { method: "POST" });
  }
  const previousIds = new Set<string>();
  if (menu.richMenuId) previousIds.add(menu.richMenuId);
  for (const item of already.richmenus ?? []) {
    if (item.richMenuId === richMenuId) continue;
    if (cleanRichMenuName(item.name) === cleanRichMenuName(menu.name)) previousIds.add(item.richMenuId);
  }
  for (const id of previousIds) {
    if (id !== richMenuId) {
      await fetch(`https://api.line.me/v2/bot/richmenu/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    }
  }
  return { richMenuId, unchanged: false };
}

export function describeRichMenu(menu: StoredRichMenu): string[] {
  return [
    menu.name,
    `トーク欄: ${menu.chatBarText}`,
    ...menu.areas.map((area, index) => `領域${index + 1}: ${actionSummary(area.action)}`),
  ];
}
