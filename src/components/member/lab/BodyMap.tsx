"use client";

const REGION_FILL_IDLE = "#1B3038";

function mix(count: number, max: number) {
  if (count <= 0 || max <= 0) return REGION_FILL_IDLE;
  const t = 0.32 + 0.68 * (count / max);
  const from = [27, 48, 56];
  const to = [72, 229, 181];
  const rgb = from.map((value, index) => Math.round(value + (to[index]! - value) * t));
  return `rgb(${rgb.join(",")})`;
}

function Figure({
  side,
  fill,
}: {
  side: "front" | "back";
  fill: { chest: string; back: string; shoulder: string; arm: string; core: string; glute: string; leg: string };
}) {
  const torso = side === "front" ? fill.chest : fill.back;
  return (
    <svg viewBox="0 0 180 400" className="h-64 w-full" role="img" aria-label={side === "front" ? "正面" : "背面"}>
      <ellipse cx="90" cy="36" rx="20" ry="24" fill="#2C4552" />
      <path d="M78 56 H102 V74 H78 Z" fill="#2C4552" />
      <path d="M46 96 Q90 78 134 96 L128 132 Q90 118 52 132 Z" fill={fill.shoulder} stroke="#0E1922" strokeWidth="2" />
      <path d="M58 112 Q90 104 122 112 L116 186 Q90 198 64 186 Z" fill={torso} stroke="#0E1922" strokeWidth="2" />
      {side === "front" ? (
        <path d="M72 186 H108 L102 248 H78 Z" fill={fill.core} stroke="#0E1922" strokeWidth="2" />
      ) : (
        <path d="M68 188 H112 L104 236 H76 Z" fill={fill.back} stroke="#0E1922" strokeWidth="2" />
      )}
      <path d="M50 108 Q24 150 22 214 Q20 246 36 248 Q46 210 54 156 Q62 120 70 108 Z" fill={fill.arm} stroke="#0E1922" strokeWidth="2" />
      <path d="M130 108 Q156 150 158 214 Q160 246 144 248 Q134 210 126 156 Q118 120 110 108 Z" fill={fill.arm} stroke="#0E1922" strokeWidth="2" />
      <path d="M74 236 Q62 250 58 300 Q54 348 60 382 Q78 390 86 378 Q90 330 92 250 Z" fill={fill.leg} stroke="#0E1922" strokeWidth="2" />
      <path d="M106 236 Q118 250 122 300 Q126 348 120 382 Q102 390 94 378 Q90 330 88 250 Z" fill={fill.leg} stroke="#0E1922" strokeWidth="2" />
      {side === "back" ? (
        <>
          <ellipse cx="78" cy="248" rx="16" ry="18" fill={fill.glute} stroke="#0E1922" strokeWidth="2" />
          <ellipse cx="102" cy="248" rx="16" ry="18" fill={fill.glute} stroke="#0E1922" strokeWidth="2" />
        </>
      ) : null}
    </svg>
  );
}

export function BodyMap({ counts }: { counts: Record<string, number> }) {
  const coreCount = (counts["腹筋"] ?? 0) + (counts["ピラティス"] ?? 0);
  const painted = [counts["胸"] ?? 0, counts["背中"] ?? 0, counts["肩"] ?? 0, counts["腕"] ?? 0, coreCount, counts["脚"] ?? 0, counts["お尻"] ?? 0];
  const max = Math.max(1, ...painted);
  const fill = {
    chest: mix(counts["胸"] ?? 0, max),
    back: mix(counts["背中"] ?? 0, max),
    shoulder: mix(counts["肩"] ?? 0, max),
    arm: mix(counts["腕"] ?? 0, max),
    core: mix(coreCount, max),
    glute: mix(counts["お尻"] ?? 0, max),
    leg: mix(counts["脚"] ?? 0, max),
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <div>
        <Figure side="front" fill={fill} />
        <div className="text-center text-[11px] text-[#91A6B0]">正面</div>
      </div>
      <div>
        <Figure side="back" fill={fill} />
        <div className="text-center text-[11px] text-[#91A6B0]">背面</div>
      </div>
    </div>
  );
}
