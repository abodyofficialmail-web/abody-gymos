"use client";

export function partFrequencyColor(count: number): string {
  if (count <= 0) return "#30454E";
  if (count <= 2) return "#23675D";
  if (count <= 4) return "#299F86";
  return "#48E5B5";
}

type Region = "chest" | "back" | "shoulder" | "arm" | "core" | "glute" | "leg";

const REGION_PART: Record<Region, string> = {
  chest: "胸",
  back: "背中",
  shoulder: "肩",
  arm: "腕",
  core: "腹筋",
  glute: "お尻",
  leg: "脚",
};

function Figure({
  side,
  counts,
  selected,
  onSelect,
}: {
  side: "front" | "back";
  counts: Record<string, number>;
  selected: string | null;
  onSelect: (part: string) => void;
}) {
  const fill = (region: Region) => partFrequencyColor(counts[REGION_PART[region]] ?? 0);
  const stroke = (region: Region) => (selected === REGION_PART[region] ? "#FFFFFF" : "#0E1922");
  const pick = (region: Region) => ({
    fill: fill(region),
    stroke: stroke(region),
    strokeWidth: selected === REGION_PART[region] ? 2.2 : 1.1,
    className: "cursor-pointer",
    onClick: () => onSelect(REGION_PART[region]),
  });

  return (
    <svg viewBox="0 0 220 470" className="h-80 w-full" role="img" aria-label={side === "front" ? "正面の部位" : "背面の部位"}>
      <ellipse cx="110" cy="36" rx="20" ry="24" fill="#2C4552" />
      <path d="M98 58 H122 V78 H98 Z" fill="#2C4552" />
      <path d="M62 96 Q110 74 158 96 L168 124 Q110 108 52 124 Z" {...pick("shoulder")} />
      {side === "front" ? (
        <>
          <path d="M68 118 Q110 106 152 118 L146 176 Q110 190 74 176 Z" {...pick("chest")} />
          <path d="M88 124 Q110 136 132 124" fill="none" stroke="#0E1922" strokeWidth="1.2" />
          <path d="M80 182 H140 L134 248 H86 Z" {...pick("core")} />
          <path d="M96 190 H124" stroke="#0E1922" strokeWidth="1" />
          <path d="M94 208 H126" stroke="#0E1922" strokeWidth="1" />
          <path d="M94 226 H126" stroke="#0E1922" strokeWidth="1" />
          <path d="M110 186 V244" stroke="#0E1922" strokeWidth="1" />
        </>
      ) : (
        <>
          <path d="M70 116 Q110 102 150 116 L142 188 Q110 204 78 188 Z" {...pick("back")} />
          <path d="M110 120 V186" stroke="#0E1922" strokeWidth="1.4" />
          <path d="M82 128 Q110 146 138 128" fill="none" stroke="#0E1922" strokeWidth="1.1" />
          <path d="M76 196 Q110 184 144 196 L134 244 Q110 258 86 244 Z" {...pick("glute")} />
          <path d="M110 200 V246" stroke="#0E1922" strokeWidth="1.1" />
        </>
      )}
      <path d="M54 116 Q28 168 24 228 Q22 262 44 266 Q56 226 62 168 Q68 128 80 116 Z" {...pick("arm")} />
      <path d="M166 116 Q192 168 196 228 Q198 262 176 266 Q164 226 158 168 Q152 128 140 116 Z" {...pick("arm")} />
      <path d="M84 248 Q66 276 62 338 Q58 392 70 428 Q92 438 102 418 Q106 356 110 262 Z" {...pick("leg")} />
      <path d="M136 248 Q154 276 158 338 Q162 392 150 428 Q128 438 118 418 Q114 356 110 262 Z" {...pick("leg")} />
      <path d="M78 300 Q92 312 100 300" fill="none" stroke="#0E1922" strokeWidth="1" />
      <path d="M120 300 Q128 312 142 300" fill="none" stroke="#0E1922" strokeWidth="1" />
    </svg>
  );
}

export function BodyMap({
  counts,
  selected,
  onSelect,
}: {
  counts: Record<string, number>;
  selected: string | null;
  onSelect: (part: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="rounded-xl bg-[#0E1922] px-1 pt-2">
        <Figure side="front" counts={counts} selected={selected} onSelect={onSelect} />
        <div className="pb-2 text-center text-[11px] tracking-[0.16em] text-[#91A6B0]">FRONT</div>
      </div>
      <div className="rounded-xl bg-[#0E1922] px-1 pt-2">
        <Figure side="back" counts={counts} selected={selected} onSelect={onSelect} />
        <div className="pb-2 text-center text-[11px] tracking-[0.16em] text-[#91A6B0]">BACK</div>
      </div>
    </div>
  );
}
