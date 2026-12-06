/**
 * 予約確定LINE等で使う店舗住所・来店案内（店舗名キーは stores.name と一致）
 */
export const STORE_VISIT_ADDRESS_BY_NAME: Record<string, string> = {
  恵比寿: `
〒150-0022
東京都渋谷区恵比寿南1-14-9
アルティｕｎ 304

⚠️Googleマップに出てくる住所と異なりますので上記の住所までお越しください。
`.trim().replace(/^/, "\n"),
  上野: `
〒110-0016
東京都台東区台東4丁目31-5 オリオンビル4F

JR御徒町駅 徒歩3分
上野駅 徒歩7分
`.trim(),
  桜木町: `
神奈川県横浜市中区野毛町2丁目59-4 パストラル野毛マリヤ201
（JR桜木町駅徒歩4分）
蕎麦屋の左側奥のエレベーターから2階に上がって奥の部屋がエーボディのジムになります！
`.trim(),
  新宿: `
東京都新宿区西新宿7-22-39興亜第二マンション401

マイバスケットの裏の奥のマンションです！ドアから奥進んでもらいますとエレベーターございますので4階401号室までお越しください！
`.trim(),
};

/** 店舗セッション用の住所テキスト。未定義店舗は空文字 */
export function storeVisitAddressText(storeName: string): string {
  const key = String(storeName ?? "").trim();
  return STORE_VISIT_ADDRESS_BY_NAME[key] ?? "";
}
