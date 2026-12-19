# abody-gymos 開発ガイド

## 作業と検証

- 作業前に `git status` で既存の変更を確認し、最新の `main` から作業ブランチを切る。依頼に関係する差分だけをコミットする。
- 依存関係をインストール後、`npm run dev` で起動し、http://localhost:3050 で確認する。
- PR 作成前に `npm run typecheck`、`npm run build` を順に実行し、結果と未確認事項を PR 本文に記載する。
- LINE の実送信は禁止。予約確定など自動送信を伴う操作も避け、送信の検証は実送信が発生しないと確認できる `dry_run` までとする。
- API キー、トークン、環境変数の値などの秘密情報をコード、ログ、チャット、コミット、PR に書かない。`.env.local` をコミットしない。

## 本番反映

[本番デプロイのルール](.cursor/rules/production-deploy.mdc) に従い、Git に記録した変更を本番の正本とする。

1. 作業ブランチにコミットして origin に push し、main 向けの PR を開く。
2. 差分と検証結果を確認し、Vercel プレビューで表示・動作を確認する。
3. 確認後に main へマージし、Git 連携による Vercel 自動デプロイの結果を確認する。

main への直接コミット・直接 push、未コミットの作業ツリーからの `vercel --prod` は禁止。同じファイルに別件の変更があれば、該当部分だけを選んでコミットする。

## Supabase のデータ抽出

[ページング取得ルール](.cursor/rules/supabase-fetch-pagination.mdc) を参照。`scripts/**/*.mjs` で予約・会員などの複数行を取得する際は、取得上限で結果が欠けないようにする。

- 単発の `.select()` で全件取得せず、[fetchAllChecked](scripts/lib/supabaseFetchAll.mjs) を使う。
- `count` と `fetched` をログに出し、不一致なら処理を失敗させる。
- 月次範囲は日本時間で月初以上・翌月初未満とする。キャンセルはクエリ側で `.neq("status", "cancelled")` により除外する。

## 翌月のトレーナーシフト

店舗別の確定パターン、目標枠数、給与・人件費上限、休憩時間は[シフト設計ルール](.cursor/rules/trainer-shift-planning.mdc) を参照。

1. 前月にキャンセル以外の予約がある会員をアクティブとする。当月利用なしの退会扱いは DB の `is_active` で判定しない。低利用者と他店舗利用を全店舗合算でも確認する。
2. 店舗ごとの目標枠を決め、希望休を先に固定する。同時枠は `effectiveBookingCapacity` に従い、上野はピーク帯に増員し、新宿は単枠を維持する。恵比寿は需要に応じて増やす。
3. 正本の `scripts/sync-final-shifts-YYYY-MM.mjs` 内の CSV を編集し、`--dry-run` で確認する。同期で confirmed になると予約枠が公開される。DB と CSV に差があれば再同期する。
4. シフト同期後に `scripts/sync-trainer-breaks-YYYY-MM.mjs` で休憩を反映する。枠数と `computeTrainerPayrollV2` による人件費を再集計する。
