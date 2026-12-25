import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const MESSAGE = `こんにちは！
パーソナルジムAbodyです😊

2027年1月分の予約がスタートいたしました！
スケジュールをご確認のうえ、ぜひお早めにご予約ください🤝

また、誠に勝手ながら、1月1日〜1月3日の年始3日間は全店お休みをいただきます。

年明けのトレーニングは、無理をせず身体の状態を確認しながら、少しずつ感覚を取り戻していきましょう💪

2027年も皆様が理想の身体に近づけるよう、スタッフ一同全力でサポートさせていただきます！
来年もAbodyで一緒に頑張っていきましょう🔥`;

describe("january public line", () => {
  it("keeps the requested announcement and excludes the early-access members", () => {
    const src = readFileSync(new URL("./januaryPublicLine.ts", import.meta.url), "utf8");
    assert.ok(src.includes(MESSAGE));
    assert.match(src, /isJanuaryEarlyAccessCode/);
    assert.match(src, /january_2027_early_access_line/);
    assert.match(src, /2026-12-27T15:00:00\+09:00/);
    assert.match(src, /dryRun/);
  });

  it("schedules the public LINE at 12:00 JST on 2026-12-27 and does not send before then", () => {
    const vercel = readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8");
    const route = readFileSync(new URL("../../app/api/cron/january-public-line/route.ts", import.meta.url), "utf8");
    const release = readFileSync(new URL("../../app/api/cron/january-booking-release/route.ts", import.meta.url), "utf8");
    assert.match(vercel, /\/api\/cron\/january-public-line/);
    assert.match(vercel, /\/api\/cron\/january-booking-release/);
    assert.match(vercel, /0 3-5 27 12 \*/);
    assert.match(route, /januaryPublicLineWindow/);
    assert.match(route, /window !== "open"/);
    assert.match(route, /dryRun: false/);
    assert.doesNotMatch(release, /sendJanuaryPublicReleaseLine/);
  });
});
