/**
 * 2027年1月の先行予約対象（最終61名）へ、開放案内のLINEを送る。
 * 本番API経由。既定は dry-run。
 *
 *   node scripts/send-january-early-line.mjs
 *   node scripts/send-january-early-line.mjs --confirm
 */
const PRODUCTION_API = process.env.MEMBER_PLANS_API_URL?.trim() || "https://abody-gymos.vercel.app";

async function main() {
  const dryRun = !process.argv.includes("--confirm");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY が未設定です。");

  const res = await fetch(`${PRODUCTION_API.replace(/\/$/, "")}/api/admin/send-january-early-line`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-service-role-key": serviceKey,
    },
    body: JSON.stringify({ dry_run: dryRun }),
  });
  const json = await res.json().catch(() => ({}));
  console.log(JSON.stringify(json, null, 2));
  if (!res.ok || json.ok === false) process.exitCode = 1;
  if (!dryRun && Number(json.sent ?? 0) === 0 && Number(json.alreadySent ?? 0) === 0) {
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
