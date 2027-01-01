/** actionSummary は lineRichMenuFile のものを呼び出し側から渡す（テスト実行時の拡張子問題回避）。 */
export type ActionSummaryFn = (action: { type?: string; text?: string; uri?: string; data?: string; richMenuAliasId?: string } | undefined) => string;

/** Muse API で返すリッチメニューの概要（トークン等の秘密情報は含めない）。 */
export type MuseRichMenuAction = {
  type: string;
  text?: string;
  uri?: string;
  data?: string;
  richMenuAliasId?: string;
  summary: string;
};

export type MuseRichMenuArea = {
  bounds: { x: number; y: number; width: number; height: number } | null;
  action: MuseRichMenuAction;
};

export type MuseRichMenu = {
  rich_menu_id: string;
  name: string;
  chat_bar_text: string;
  selected: boolean;
  size: { width: number; height: number } | null;
  is_default: boolean;
  aliases: string[];
  areas: MuseRichMenuArea[];
};

type RemoteMenuLike = {
  richMenuId?: string;
  name?: string;
  chatBarText?: string;
  selected?: boolean;
  size?: { width?: number; height?: number };
  areas?: Array<{
    bounds?: { x?: number; y?: number; width?: number; height?: number };
    action?: { type?: string; text?: string; uri?: string; data?: string; richMenuAliasId?: string };
  }>;
};

export function summarizeRichMenuAction(
  action: { type?: string; text?: string; uri?: string; data?: string; richMenuAliasId?: string } | undefined,
  actionSummary: ActionSummaryFn,
): MuseRichMenuAction {
  const type = String(action?.type ?? "");
  const result: MuseRichMenuAction = { type, summary: actionSummary(action) };
  if (action?.text) result.text = action.text;
  if (action?.uri) result.uri = action.uri;
  if (action?.data) result.data = action.data;
  if (action?.richMenuAliasId) result.richMenuAliasId = action.richMenuAliasId;
  return result;
}

export function summarizeRichMenus(params: {
  menus: RemoteMenuLike[];
  aliases: Array<{ richMenuAliasId: string; richMenuId: string }>;
  defaultId: string;
  actionSummary: ActionSummaryFn;
}): MuseRichMenu[] {
  const aliasesByMenu = new Map<string, string[]>();
  for (const alias of params.aliases ?? []) {
    const list = aliasesByMenu.get(alias.richMenuId) ?? [];
    list.push(alias.richMenuAliasId);
    aliasesByMenu.set(alias.richMenuId, list);
  }
  return (params.menus ?? []).map((menu) => {
    const richMenuId = String(menu.richMenuId ?? "");
    const width = Number(menu.size?.width);
    const height = Number(menu.size?.height);
    return {
      rich_menu_id: richMenuId,
      name: String(menu.name ?? ""),
      chat_bar_text: String(menu.chatBarText ?? ""),
      selected: Boolean(menu.selected),
      size: Number.isFinite(width) && Number.isFinite(height) ? { width, height } : null,
      is_default: !!params.defaultId && richMenuId === params.defaultId,
      aliases: aliasesByMenu.get(richMenuId) ?? [],
      areas: (menu.areas ?? []).map((area) => {
        const b = area.bounds;
        const bounds =
          b && [b.x, b.y, b.width, b.height].every((v) => Number.isFinite(Number(v)))
            ? { x: Number(b.x), y: Number(b.y), width: Number(b.width), height: Number(b.height) }
            : null;
        return { bounds, action: summarizeRichMenuAction(area.action, params.actionSummary) };
      }),
    };
  });
}
