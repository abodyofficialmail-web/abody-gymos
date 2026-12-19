# Muse 専用 API（/api/muse/*）

Muse から予約・会員データの読み取りと、承認済み LINE 連絡の送信を行うための API。
既存の管理画面 API とは分離し、API キー認証で守る。

## 環境変数（Vercel）

| 変数 | 用途 |
| --- | --- |
| `MUSE_API_KEY_READ` | 読み取り用キー（長いランダム文字列） |
| `MUSE_API_KEY_WRITE` | 送信用キー（読み取りも可。読み取り用とは別の値にする） |
| `MUSE_LINE_SEND_ENABLED` | `true` のときだけ LINE 送信を許可。**最初は `false`（または未設定）** |

- キーは Vercel の環境変数と Muse 側の安全な保管庫にだけ置く。リポジトリ・チャット・スクショに書かない。
- 未設定の場合は fail closed（503）になり、誰も使えない。
- キーを漏らした場合は Vercel 側の値を差し替えて再デプロイすれば即無効化できる。

## 認証

全エンドポイントで `Authorization: Bearer <キー>` が必要。

- 読み取り（health / reservations / members / stats）: READ または WRITE キー
- LINE 送信（line-messages / open-slot-invites の `dry_run=false`）: WRITE キー **かつ** `MUSE_LINE_SEND_ENABLED=true`
- 空き枠案内の確認（open-slot-invites の `dry_run=true`、既定）: READ または WRITE キー（送信しない）

## エンドポイント

日付はすべて Asia/Tokyo の暦日（`YYYY-MM-DD`）。

### GET /api/muse/health

接続確認。設定状況を真偽値だけで返す（秘密情報は返さない）。

### GET /api/muse/reservations

| パラメータ | 説明 |
| --- | --- |
| `from` / `to` | 期間（最大 62 日、省略時は今日） |
| `store` | 店舗名（例: `新宿`）または store_id |
| `status` | 例: `confirmed` / `cancelled` |
| `type` | `member`（会員予約）/ `trial`（member_id が無い体験・ゲスト予約） |
| `limit` / `offset` | 既定 100、最大 500 |

返す項目: 予約 ID、店舗、開始・終了、ステータス、種別、会員番号・氏名（体験は guest_name）、
トレーナー名、`has_line`（LINE 連携の有無）。
`line_user_id` / email / 電話番号は返さない。

### GET /api/muse/members

| パラメータ | 説明 |
| --- | --- |
| `q` | 氏名・会員番号の部分一致 |
| `store` | 店舗名または store_id |
| `channel` | `default`（恵比寿）/ `ueno` / `sakuragicho` / `shinjuku` / `fukuoka` |
| `active` | `true` / `false` |
| `membership_status` | `active` / `hiatus` / `withdrawn` |
| `limit` / `offset` | 既定 50、最大 100 |

返す項目: 会員 ID、会員番号、氏名、店舗、LINE チャネル、`has_line`、在籍状態、プラン、入会日（joined_at）。
`line_user_id` / email / 電話番号は返さない。

### GET /api/muse/stats

`from` / `to`（最大 92 日）の店舗別集計。

- `reservations_total` / `by_status`: 予約数とステータス別内訳
- `member_reservations` / `trial_reservations`: 会員予約 / 体験・ゲスト予約（member_id なし）
- `attended`: 開始済みでキャンセル・消化キャンセル以外の予約数（来店の近似）
- `cancellations`: `cancelled` / `canceled`
- `no_shows`: notes の `karte_consumed_cancel=no_show` 等で判定できる未来店
- `new_enrollments`: `members.joined_at` が期間内の会員数（joined_at 未入力の会員は含まない）

### POST /api/muse/line-messages

既存の `pushLineTextForMember` 経由で、会員の連携チャネル（店舗公式 LINE）から送信する。

```json
{
  "member_code": "SHI001",
  "text": "本文（最大4800文字）",
  "idempotency_key": "2027-01-05-reminder-SHI001",
  "purpose": "trial_reminder"
}
```

- `member_id`（UUID）でも指定可能。どちらか必須。
- `idempotency_key`（8〜128 文字、英数字と `. _ : -`）必須。同じキーでは二度送らず、前回の結果を返す。
  同じキーで宛先や本文が違う場合は 409。
- 退会済み・無効化された会員、LINE 未連携の会員には送らない（422）。
- 送信前に `muse_line_message_logs` へ監査ログ（本文ハッシュ・文字数・目的・結果）を記録する。
  ログ記録に失敗した場合は送信しない。本文そのものは既存の `line_chat_messages` に保存される。
- `status: "pending"` が返った場合（同時実行・処理中）は、少し待って同じキーで再照会する。
  pending のまま固まった場合は自動再送せず、ログと LINE トーク履歴を目視確認してから判断する。

### POST /api/muse/open-slot-invites

「新宿のあまり来れてない人に今日の空き枠をLINEで案内して」を Muse から実行するための API。
その日の空き枠を複数カードのカルーセル（最大11枠＋一覧カード）で送り、会員が好きな枠を選んで予約できる。
既存の招待カード仕組み（`inviteShiftBooking`）と低来店抽出（`storeLowBookingMembers`）を共用する。

想定フロー:

1. ユーザーが Muse に指示する（例:「新宿のあまり来れてない人に今日の空き枠をLINEで案内して」）
2. Muse が `dry_run=true` で空き枠・対象者・文面プレビューを取得する
3. Muse が枠の時間・宛先一覧・文面をユーザーに見せ、承認を得る
4. Muse が `dry_run=false` + `idempotency_key` で送信し、結果を報告する

```json
{
  "store_name": "新宿",
  "date": "2026-12-19",
  "low_booking_max": 4,
  "dry_run": true
}
```

| フィールド | 説明 |
| --- | --- |
| `store_name` / `store_id` | どちらか必須（例: `新宿`） |
| `date` | 省略時は今日（JST）。過去日・15日以上先は不可 |
| `low_booking_max` | 今月の終了セッション数がこの回数以下の会員を対象にする（既定 4、0〜31） |
| `member_codes` | 明示指定すると低来店抽出の代わりにこの会員だけが対象（店舗・在籍・LINE連携は検証する） |
| `exclude_member_codes` | 対象から外す会員番号 |
| `slot_starts` | カードに載せる開始時刻（`HH:00` / `HH:30`）を明示指定する。省略時はその日の空き枠すべて |
| `slot_labels` | 開始時刻ごとのカード表示ラベル（例: `{"16:00": "ピラティスかストレッチ"}`）。`slot_starts` 指定時はその範囲内のみ |
| `invite_shift` | `{trainer_name, start, end}`。通常の予約画面に出ない招待限定シフト（`booking_visibility=invite`）を実送信時に作成・更新し、案内した会員だけが予約できる追加枠にする。`dry_run` ではシフトを作らない |
| `intro` | カスタム本文。`{store_name}` `{date_label}` `{slots}`（`14:30 / 16:30`）`{slot_count}` が使える。省略時は実際の時刻入りの既定文 |
| `dry_run` | 既定 `true`（送信しない）。`false` で実送信 |
| `idempotency_key` | 実送信時必須。会員ごとに `${key}:${member_code}` で冪等ログを取り、二度送らない |
| `idempotency_key`（dry_run時） | 指定すると送信せず、既存送信ログを `existing_sends` で返す（送信が途中で止まった場合の確認用） |
| `limit` | 宛先上限（既定 50、最大 100）。超過分は `skipped` に `over_limit` で入る |

dry_run レスポンス: 店舗・日付・担当トレーナー、空き開始時刻 `open_starts`、案内に載る枠 `slots`、
シフト外で載らない枠 `uncovered_open_starts`、`slot_starts` 指定時は `requested_slot_starts`、
`invite_shift` 指定時は招待限定シフトの情報（既存有無・予約できない時刻 `unavailable_starts`）、
対象者 `recipients`（会員番号・氏名・今月回数）、
除外理由付き `skipped`（`no_line` / `excluded` / `over_limit` / `not_found` / `wrong_store` / `inactive`）、
文面プレビュー `intro_preview`。`line_user_id` / email / 電話番号は返さない。

制約:

- 開始まで60分以内の枠は案内しない。
- 招待はトレーナーのシフト単位で、空き枠を最も多くカバーするシフトを1つ選ぶ。
  複数トレーナーの枠が混ざる日は `uncovered_open_starts` の枠が案内に載らないので、
  Muse は dry_run 結果でそれをユーザーに知らせること。
- カードは最大11枠。12枠目以降は「時間の一覧を見る」ページから選べる。
- 実送信は会員ごとに `muse_line_message_logs`（purpose=`open_slot_invite`、本文ハッシュのみ）へ
  先に記録し、記録できない会員には送らない。同じキーでの再実行は前回結果を返し、再送しない。
- `invite_shift` の追加枠は通常ブースの予約と並行できるが、担当トレーナー自身に
  予約が入った時間は閉じるため、担当が同時に2人を担当することはない。
  通常の予約画面・通常予約APIからは招待限定シフトが見えないので、
  カードを受け取った会員だけが予約できる。
- 低来店抽出は今月入会・休会・退会・無効会員を除く（既存 `storeLowBookingMembers` の仕様）。
  回数は今月「終わった」セッション数で、これからの予約は数えない。


## 使い方（curl 例）

```bash
BASE=https://<本番ドメイン>
curl -s "$BASE/api/muse/health" -H "Authorization: Bearer $MUSE_API_KEY_READ"
curl -s "$BASE/api/muse/reservations?from=2027-01-05&to=2027-01-05&store=新宿&type=trial" \
  -H "Authorization: Bearer $MUSE_API_KEY_READ"
curl -s "$BASE/api/muse/stats?from=2027-01-04&to=2027-01-18" \
  -H "Authorization: Bearer $MUSE_API_KEY_READ"
# 空き枠案内: まず dry_run で枠・対象者・文面を確認（送信しない）
curl -s -X POST "$BASE/api/muse/open-slot-invites" \
  -H "Authorization: Bearer $MUSE_API_KEY_READ" \
  -H "Content-Type: application/json" \
  -d '{"store_name":"新宿","low_booking_max":4,"dry_run":true}'
# 承認後に実送信（WRITE キー + MUSE_LINE_SEND_ENABLED=true が必要）
curl -s -X POST "$BASE/api/muse/open-slot-invites" \
  -H "Authorization: Bearer $MUSE_API_KEY_WRITE" \
  -H "Content-Type: application/json" \
  -d '{"store_name":"新宿","low_booking_max":4,"dry_run":false,"idempotency_key":"2026-12-19-shinjuku-open-slots"}'
curl -s -X POST "$BASE/api/muse/line-messages" \
  -H "Authorization: Bearer $MUSE_API_KEY_WRITE" \
  -H "Content-Type: application/json" \
  -d '{"member_code":"SHI001","text":"テスト","idempotency_key":"test-20270105-SHI001","purpose":"test"}'
```

## 導入手順

1. Supabase にマイグレーション `20261218120000_muse_line_message_logs.sql` を適用する。
2. Vercel の Preview 環境に `MUSE_API_KEY_READ` / `MUSE_API_KEY_WRITE` を設定し、
   `MUSE_LINE_SEND_ENABLED=false` のままプレビューで読み取り API を確認する。
3. 本番環境にも同じキーを設定してマージ・デプロイし、読み取りを確認する。
4. Muse 側にキーを登録して接続する。
5. LINE 送信を有効化する前に、テスト用会員（自分の LINE 連携会員）宛てで
   `MUSE_LINE_SEND_ENABLED=true` にして 1 通だけ確認する。
6. 運用では、Muse が宛先と文面を提示し、承認を得てから送信する。
   定型リマインドの自動化は、承認済みテンプレートが固まってから別途検討する。
