import {
  validateCleaningSubmission,
  type UenoCleaningArea,
  type UenoCleaningCheckInput,
  type UenoCleaningPhotoInput,
  type UenoCleaningPhotoSlot,
} from "./uenoOpenSlotCleaning";

export const SHINJUKU_CLEANING_VIDEO_URL = "https://www.youtube.com/shorts/NbZ_gkPq7to";

const IMG = "/open-slot-cleaning/shinjuku";

export const SHINJUKU_CLEANING_AREAS: UenoCleaningArea[] = [
  {
    key: "sink",
    label: "シンク周り",
    videoUrl: SHINJUKU_CLEANING_VIDEO_URL,
    places: [
      {
        key: "sink",
        label: "シンク周り",
        manual: [
          "シンク全体を軽く濡らしておく。",
          "クエン酸を満遍なくかける。",
          "激落ちくんで擦る。",
          "水を流す。",
          "マイクロファイバータオルで水気を拭き取る。",
        ],
        images: [
          { src: `${IMG}/sink-supplies.jpg`, alt: "クエン酸、メラミンスポンジ、マイクロファイバータオル" },
          { src: `${IMG}/sink-after.jpg`, alt: "拭き取り後のシンク" },
        ],
        steps: [
          { key: "wet", label: "濡らす", detail: "シンク全体を軽く濡らした。" },
          { key: "citric", label: "クエン酸", detail: "クエン酸を満遍なくかけた。" },
          { key: "scrub", label: "擦る", detail: "激落ちくんで擦った。" },
          { key: "rinse", label: "流す", detail: "水を流した。" },
          { key: "wipe", label: "拭き取り", detail: "マイクロファイバータオルで水気を拭き取った。" },
        ],
      },
    ],
  },
  {
    key: "drain",
    label: "排水溝",
    videoUrl: null,
    places: [
      {
        key: "drain",
        label: "排水溝",
        manual: [
          "受け皿・排水溝本体にカビキラーを吹きかけ、5分ほど放置する。",
          "激落ちくん、もしくは歯ブラシで擦り、ゴミや黒ずみを除去する。",
          "しっかり水で流し、30分ほど乾燥させる。",
        ],
        images: [
          { src: `${IMG}/drain-1.jpg`, alt: "受け皿と排水溝にカビキラーを吹きかける" },
          { src: `${IMG}/drain-2.jpg`, alt: "受け皿を外し、激落ちくんで擦る" },
          { src: `${IMG}/drain-3.jpg`, alt: "排水溝本体の黒ずみ" },
          { src: `${IMG}/drain-4.jpg`, alt: "外したゴミ受け" },
          { src: `${IMG}/drain-5.jpg`, alt: "流したあとの排水溝" },
        ],
        steps: [
          { key: "spray", label: "カビキラー", detail: "受け皿と排水溝に吹きかけ、5分ほど置いた。" },
          { key: "scrub", label: "擦る", detail: "激落ちくん、もしくは歯ブラシでゴミや黒ずみを取った。" },
          { key: "rinse", label: "流して乾燥", detail: "水で流し、乾燥させている。" },
        ],
      },
    ],
  },
  {
    key: "toilet",
    label: "トイレ清掃",
    videoUrl: "https://www.youtube.com/shorts/3fYF7LsLajg",
    places: [
      {
        key: "seat",
        label: "便器拭き掃除",
        manual: [
          "トイレシートで、便座の蓋の裏側、便器の縁とサイドを拭く。",
          "立って用を足すので、サイドの汚れがつきやすい。",
        ],
        images: [
          { src: `${IMG}/toilet-supplies.jpg`, alt: "トイレシート、流せるブラシ、トイレハイター" },
          { src: `${IMG}/toilet-paper.jpg`, alt: "ペーパーホルダー" },
        ],
        steps: [{ key: "wipe", label: "便器を拭く", detail: "蓋の裏側、便器の縁とサイドを拭いた。" }],
      },
      {
        key: "bowl",
        label: "便器内掃除",
        manual: [
          "使い捨て便器ブラシを使う。",
          "便がへばりついているとき、黒ずみが目立つときに清掃する。",
          "頑固な汚れで取れない場合は、月1程度のペースでトイレハイターを入れて対応する。",
        ],
        steps: [{ key: "brush", label: "便器内", detail: "汚れがあればブラシで落とした。取れない黒ずみは月1程度でハイター。" }],
      },
      {
        key: "floor",
        label: "床掃除",
        manual: ["掃除機の先端を外して、端や奥までしっかりかける。"],
        steps: [{ key: "vacuum", label: "床", detail: "先端を外して、端と奥まで掃除機をかけた。" }],
      },
    ],
  },
  {
    key: "pilates",
    label: "ピラティスブース",
    videoUrl: "https://www.youtube.com/shorts/QA5cZOYUjaY",
    places: [
      {
        key: "inside",
        label: "内部",
        manual: ["埃が溜まりやすいので、アルコールスプレーをキッチンペーパーにかけて拭く。"],
        images: [{ src: `${IMG}/pilates-supplies.jpg`, alt: "アルコールスプレーとキッチンペーパー" }],
        steps: [{ key: "wipe", label: "内部", detail: "アルコールスプレーをキッチンペーパーにかけて、内部を拭いた。" }],
      },
      {
        key: "seat",
        label: "シート部分",
        manual: [
          "アルコールシートで、お客様が触れる部分を拭く。",
          "スプリングの劣化を防ぐため、バネが引っかかっていない状態を通常にしておく。",
        ],
        steps: [
          { key: "wipe", label: "シート", detail: "お客様が触れる部分をアルコールシートで拭いた。" },
          { key: "spring", label: "バネ", detail: "バネが引っかかっていない状態に戻した。" },
        ],
      },
    ],
  },
  {
    key: "frame",
    label: "マシンフレーム拭き掃除",
    videoUrl: "https://www.youtube.com/shorts/HK09CiE9lSE",
    places: [
      {
        key: "frame",
        label: "マシンフレーム",
        manual: [
          "アルコールスプレーをキッチンペーパーに吹きかけて、フレームの埃と汚れを拭く。",
          "フレームの上部、天井に近い部分に埃が溜まりやすいので、そこも拭く。",
        ],
        images: [{ src: `${IMG}/frame-wipe.jpg`, alt: "フレームの上部を拭く" }],
        steps: [
          { key: "wipe", label: "フレーム", detail: "キッチンペーパーにアルコールを吹きかけて、フレームを拭いた。" },
          { key: "top", label: "上部", detail: "天井に近いフレーム上部の埃を拭いた。" },
        ],
      },
    ],
  },
  {
    key: "mirror",
    label: "鏡清掃",
    videoUrl: "https://www.youtube.com/shorts/4XOYrx4IlAE",
    places: [
      {
        key: "mirror",
        label: "鏡",
        manual: [
          "アルコールスプレーをマイクロファイバータオルに吹きかける。",
          "タオルで鏡を拭き、水気がなくなるまで拭く。",
          "スプレーを直接鏡にかけると水垢がつくので、必ずタオルにかける。",
        ],
        images: [{ src: `${IMG}/mirror-wipe.jpg`, alt: "スプレーはタオルにかけてから鏡を拭く" }],
        steps: [
          { key: "spray", label: "スプレー", detail: "スプレーはタオルにかけた。鏡には直接かけていない。" },
          { key: "wipe", label: "拭き取り", detail: "水気がなくなるまで鏡を拭いた。" },
        ],
      },
    ],
  },
  {
    key: "floor-wipe",
    label: "床拭き掃除",
    videoUrl: "https://www.youtube.com/shorts/YfN_p5NNVro",
    places: [
      {
        key: "floor",
        label: "床",
        manual: [
          "マイクロファイバータオルを水につけて拭く。",
          "アルコールシートやキッチンタオルは繊維が付着するので使わない。",
        ],
        images: [{ src: `${IMG}/floor-wipe.jpg`, alt: "水で濡らしたマイクロファイバータオル" }],
        steps: [{ key: "wipe", label: "床拭き", detail: "水で濡らしたマイクロファイバータオルで床を拭いた。" }],
      },
    ],
  },
];

export function isShinjukuStoreName(name: string): boolean {
  return String(name ?? "").replace(/店$/u, "").trim() === "新宿";
}

/** 当日以外でも、新宿のこの日だけ空き枠タスクの欄を出して中身を確認する。 */
export const SHINJUKU_OPEN_SLOT_REVIEW_DATE = "2026-12-16";

export function showsShinjukuOpenSlotReview(storeName: string, dateYmd: string): boolean {
  return isShinjukuStoreName(storeName) && dateYmd === SHINJUKU_OPEN_SLOT_REVIEW_DATE;
}

export function validateShinjukuCleaningSubmission(input: {
  areaKey: string;
  slotStart: string;
  checks: UenoCleaningCheckInput[];
  photos: UenoCleaningPhotoInput[];
  note?: string | null;
}): { ok: true; taskLabel: string; detail: string; slots: UenoCleaningPhotoSlot[] } | { ok: false; error: string } {
  return validateCleaningSubmission(SHINJUKU_CLEANING_AREAS, input);
}
