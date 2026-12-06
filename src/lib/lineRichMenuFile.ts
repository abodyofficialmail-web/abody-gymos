export const RICH_MENU_CHANNELS = {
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

const SIZES: Array<[number, number]> = [
  [2500, 1686],
  [2500, 843],
  [1200, 810],
  [1200, 405],
  [800, 540],
  [800, 270],
];

type MenuLike = {
  name?: string;
  chatBarText?: string;
  selected?: boolean;
  size?: { width?: number; height?: number };
  areas?: Array<{ bounds?: { x?: number; y?: number; width?: number; height?: number }; action?: { type?: string } }>;
};

export function menuFolderName(name: string, used: Set<string>): string {
  const base = String(name || "menu").replace(/[\\/:\u0000]/g, " ").trim() || "menu";
  let folder = base;
  let n = 2;
  while (used.has(folder)) {
    folder = `${base}-${n}`;
    n += 1;
  }
  used.add(folder);
  return folder;
}

export function richMenuCreateBody(menu: MenuLike & { size: { width: number; height: number }; areas: unknown[] }) {
  return {
    size: { width: menu.size.width, height: menu.size.height },
    selected: Boolean(menu.selected),
    name: menu.name,
    chatBarText: menu.chatBarText,
    areas: menu.areas,
  };
}

export function validateRichMenu(menu: MenuLike): string[] {
  const errors: string[] = [];
  const width = Number(menu?.size?.width);
  const height = Number(menu?.size?.height);
  if (!SIZES.some(([w, h]) => w === width && h === height)) {
    errors.push("画像サイズは 2500×1686、2500×843、1200×810、1200×405、800×540、800×270 のいずれかです。");
  }
  const name = String(menu?.name ?? "");
  if (!name.trim() || name.length > 300) errors.push("メニュー名を300文字以内で入れてください。");
  const bar = String(menu?.chatBarText ?? "");
  if (!bar.trim() || bar.length > 14) errors.push("トーク欄の文字は14文字以内です。");
  const areas = Array.isArray(menu?.areas) ? menu.areas : [];
  if (areas.length < 1 || areas.length > 20) errors.push("タップ領域は1個から20個です。");
  areas.forEach((area, index) => {
    const bounds = area?.bounds ?? {};
    const x = Number(bounds.x);
    const y = Number(bounds.y);
    const w = Number(bounds.width);
    const h = Number(bounds.height);
    const inside =
      [x, y, w, h].every((value) => Number.isInteger(value) && value >= 0) && x + w <= width && y + h <= height && w > 0 && h > 0;
    if (!inside) errors.push(`領域${index + 1}が画像の外に出ています。`);
    if (!area?.action?.type) errors.push(`領域${index + 1}の動作がありません。`);
  });
  return errors;
}

/** 無料体験予約のタップ文章はトークに出さず、予約フォームだけ返す。 */
export function quietTrialBookingTap<T extends { type?: string; text?: string }>(action: T): T | { type: "postback"; data: "trial-book" } {
  if (action?.type !== "message") return action;
  const normalized = String(action.text ?? "").normalize("NFKC").replace(/[\s\u3000]+/g, "");
  if (!normalized.startsWith("初回の無料体験希望ですね")) return action;
  return { type: "postback", data: "trial-book" };
}

export function actionSummary(action: { type?: string; text?: string; uri?: string; data?: string; richMenuAliasId?: string } | undefined): string {
  const type = String(action?.type ?? "");
  if (type === "message") return `メッセージ「${action?.text ?? ""}」`;
  if (type === "uri") return `リンク ${action?.uri ?? ""}`;
  if (type === "postback") return `ポストバック ${action?.data ?? ""}`;
  if (type === "richmenuswitch") return `メニュー切替 ${action?.richMenuAliasId ?? ""}`;
  return type || "未設定";
}
