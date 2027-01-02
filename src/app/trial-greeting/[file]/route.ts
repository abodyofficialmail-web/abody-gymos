import { TRIAL_GREETING_IMAGES } from "@/lib/trialGreetingImages";

export const dynamic = "force-static";

/** 体験用LINE挨拶の画像を /trial-greeting/<file>.jpg で配信する。 */
export function GET(_req: Request, { params }: { params: { file: string } }) {
  const base64 = TRIAL_GREETING_IMAGES[params.file];
  if (!base64) return new Response("not found", { status: 404 });
  return new Response(Buffer.from(base64, "base64"), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=86400, immutable",
    },
  });
}
