import { LabBottomNav, type LabNavId } from "@/components/member/lab/LabBottomNav";

export function LabTheme() {
  return (
    <style>{`
      html, body { background: #0E1922 !important; color: #ffffff; color-scheme: dark; }
      body { background: #0E1922 !important; }
    `}</style>
  );
}

export function LabSplash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0E1922] px-6 text-white">
      <div className="text-[12px] font-semibold tracking-[0.22em] text-[#48E5B5]">ABODY LAB</div>
      <p className="mt-3 text-sm text-[#91A6B0]">昨日よりも、理想の自分へ。</p>
      <div className="mt-6 h-8 w-8 animate-spin rounded-full border-2 border-[#223742] border-t-[#48E5B5]" aria-label="読み込み中" />
    </div>
  );
}

export function LabError({
  message,
  onRetry,
  nav,
  phase1Pilot = false,
}: {
  message: string;
  onRetry: () => void;
  nav?: LabNavId;
  phase1Pilot?: boolean;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0E1922] px-6 text-center text-white">
      <div className="text-[12px] font-semibold tracking-[0.22em] text-[#48E5B5]">ABODY LAB</div>
      <p className="mt-4 text-sm leading-relaxed text-[#91A6B0]">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 min-h-11 rounded-xl bg-[#48E5B5] px-5 text-sm font-semibold text-[#0E1922]"
      >
        再読み込み
      </button>
      {nav ? <LabBottomNav active={nav} phase1Pilot={phase1Pilot} /> : null}
    </div>
  );
}

export function LabPageSkeleton({
  title,
  nav,
  phase1Pilot = false,
}: {
  title: string;
  nav: LabNavId;
  phase1Pilot?: boolean;
}) {
  return (
    <div className="min-h-screen bg-[#0E1922] text-white">
      <div className="mx-auto min-h-screen w-full max-w-md px-4 pb-28 pt-5">
        <div className="text-[11px] font-semibold tracking-[0.18em] text-[#48E5B5]">ABODY LAB</div>
        <h1 className="mt-2 text-xl font-bold">{title}</h1>
        <div className="mt-4 space-y-3">
          <div className="h-28 animate-pulse rounded-2xl bg-[#192A35]" />
          <div className="h-40 animate-pulse rounded-2xl bg-[#192A35]" />
          <div className="grid grid-cols-2 gap-2">
            <div className="h-24 animate-pulse rounded-2xl bg-[#223742]" />
            <div className="h-24 animate-pulse rounded-2xl bg-[#223742]" />
          </div>
        </div>
      </div>
      <LabBottomNav active={nav} phase1Pilot={phase1Pilot} />
    </div>
  );
}
