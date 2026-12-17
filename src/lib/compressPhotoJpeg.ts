import { OPEN_SLOT_PHOTO_BASE64_MAX } from "./openSlotPhoto";

const ATTEMPTS = [
  { edge: 1920, quality: 0.85 },
  { edge: 1920, quality: 0.75 },
  { edge: 1600, quality: 0.72 },
  { edge: 1280, quality: 0.72 },
  { edge: 1280, quality: 0.55 },
  { edge: 960, quality: 0.5 },
  { edge: 800, quality: 0.45 },
];

function encodeJpeg(image: HTMLImageElement, maxEdge: number, quality: number, retained: HTMLCanvasElement[]): Promise<string> {
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  retained.push(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("写真を処理できません"));
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("写真を処理できません"));
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const base64 = String(reader.result ?? "").split(",")[1] ?? "";
          if (!base64) reject(new Error("写真を処理できません"));
          else resolve(base64);
        };
        reader.onerror = () => reject(new Error("写真を処理できません"));
        reader.readAsDataURL(blob);
      },
      "image/jpeg",
      quality
    );
  });
}

export function compressPhotoJpeg(file: File, maxBase64 = OPEN_SLOT_PHOTO_BASE64_MAX): Promise<string> {
  const limit = Math.min(OPEN_SLOT_PHOTO_BASE64_MAX, Math.max(100, maxBase64));
  const retained: HTMLCanvasElement[] = [];
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      void (async () => {
        try {
          let last = "";
          for (const attempt of ATTEMPTS) {
            last = await encodeJpeg(image, attempt.edge, attempt.quality, retained);
            if (last.length <= limit) {
              resolve(last);
              return;
            }
          }
          reject(new Error("写真が大きすぎます。付け直してください"));
        } catch (e) {
          reject(e instanceof Error ? e : new Error("写真を処理できません"));
        } finally {
          URL.revokeObjectURL(url);
          retained.length = 0;
        }
      })();
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("写真を読み取れません"));
    };
    image.src = url;
  });
}
