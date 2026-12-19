import { museCapabilities, requireMuseAuth } from "@/lib/museApiAuth";
import { museJson } from "@/lib/museApi";

export const dynamic = "force-dynamic";

/** GET /api/muse/health — 接続確認と設定状況（真偽値のみ。秘密情報は返さない） */
export async function GET(req: Request) {
  const auth = requireMuseAuth(req, "read");
  if (!auth.ok) return museJson({ ok: false, error: auth.error }, auth.status);
  return museJson({
    ok: true,
    scope: auth.scope,
    capabilities: museCapabilities(),
  });
}
