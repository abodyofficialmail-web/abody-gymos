import { cookies } from "next/headers";
import { clearMemberIdCookie } from "../_cookies";
import { LAB_HINT_COOKIE } from "@/lib/memberLabSession";

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export async function POST() {
  const keepLab = cookies().get(LAB_HINT_COOKIE)?.value === "1";
  clearMemberIdCookie();
  if (keepLab) {
    cookies().set({
      name: LAB_HINT_COOKIE,
      value: "1",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 90,
    });
  }
  return json({ ok: true });
}
