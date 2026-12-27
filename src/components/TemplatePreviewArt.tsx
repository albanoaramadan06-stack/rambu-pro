import type { AppTemplate } from '../types';

interface TemplatePreviewArtProps {
  kind: AppTemplate['previewKind'];
}

export function TemplatePreviewArt({ kind }: TemplatePreviewArtProps) {
  return (
    <div
      aria-hidden="true"
      className="relative w-full aspect-[16/10] bg-[#0B0B11] overflow-hidden border-b border-[#262634] flex items-center justify-center p-4"
    >
      <div
        className="absolute inset-0 opacity-60"
        style={{
          background:
            kind === 'wallet' || kind === 'business'
              ? 'radial-gradient(circle at 80% 15%, rgba(250,204,21,0.16), transparent 55%), radial-gradient(circle at 20% 85%, rgba(124,58,237,0.22), transparent 60%)'
              : 'radial-gradient(circle at 20% 15%, rgba(124,58,237,0.24), transparent 55%), radial-gradient(circle at 85% 85%, rgba(250,204,21,0.12), transparent 60%)',
        }}
      />

      {kind === 'social' && (
        <div className="relative w-full max-w-[230px] rounded-xl bg-[#14141E] border border-[#2C2C3E] p-3 flex flex-col gap-2.5 shadow-xl">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-full bg-[#7C3AED] shrink-0" />
            <div className="flex-1 space-y-1">
              <div className="h-2 w-20 rounded bg-[#F4F3F8]/80" />
              <div className="h-1.5 w-12 rounded bg-[#A6A3B8]/40" />
            </div>
            <div className="h-2 w-2 rounded-full bg-[#FACC15]" />
          </div>
          <div className="h-16 w-full rounded-lg bg-gradient-to-br from-[#2B1B4D] via-[#1C1A2E] to-[#3B2B15] border border-white/5" />
          <div className="flex items-center justify-between pt-0.5">
            <div className="flex items-center gap-2">
              <div className="h-2 w-8 rounded bg-[#FACC15]/80" />
              <div className="h-2 w-8 rounded bg-[#A78BFA]/60" />
            </div>
            <div className="h-2 w-5 rounded bg-white/25" />
          </div>
        </div>
      )}

      {kind === 'wallet' && (
        <div className="relative w-full max-w-[230px] rounded-xl bg-gradient-to-br from-[#1D1530] via-[#14141E] to-[#1A1812] border border-[#3B2F5A] p-3.5 flex flex-col justify-between h-[126px] shadow-xl">
          <div className="flex items-start justify-between">
            <div>
              <div className="h-1.5 w-14 rounded bg-[#A6A3B8]/50 mb-2" />
              <div className="font-display text-lg font-bold text-[#F4F3F8] tabular-nums leading-none">
                $14,820.50
              </div>
            </div>
            <div className="w-7 h-5 rounded bg-[#FACC15] opacity-95" />
          </div>
          <div className="flex items-center justify-between gap-2 pt-2">
            <div className="flex-1 h-7 rounded-lg bg-[#FACC15] flex items-center justify-center">
              <div className="h-1.5 w-9 rounded bg-[#09090D]" />
            </div>
            <div className="flex-1 h-7 rounded-lg bg-white/10 flex items-center justify-center">
              <div className="h-1.5 w-9 rounded bg-[#F4F3F8]/70" />
            </div>
          </div>
        </div>
      )}

      {kind === 'shop' && (
        <div className="relative w-full max-w-[240px] grid grid-cols-2 gap-2.5">
          {[
            { bar: 'from-[#2A1F44] to-[#191926]', tag: 'bg-[#FACC15]' },
            { bar: 'from-[#2F2A18] to-[#191926]', tag: 'bg-[#A78BFA]' },
          ].map((card, i) => (
            <div
              key={i}
              className="rounded-xl bg-[#14141E] border border-[#2C2C3E] p-2 flex flex-col gap-2 shadow-lg"
            >
              <div className={`h-14 rounded-lg bg-gradient-to-br ${card.bar} border border-white/5`} />
              <div className="space-y-1.5">
                <div className="h-2 w-16 rounded bg-[#F4F3F8]/80" />
                <div className="flex items-center justify-between">
                  <div className="h-1.5 w-8 rounded bg-[#A6A3B8]/50" />
                  <div className={`h-2.5 w-5 rounded ${card.tag}`} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {kind === 'playstore' && (
        <div className="relative w-full max-w-[236px] rounded-xl bg-[#14141E] border border-[#2C2C3E] p-3 flex flex-col gap-2 shadow-xl">
          {[
            { icon: 'bg-[#7C3AED]', action: 'bg-[#FACC15]', dark: true },
            { icon: 'bg-[#FACC15]', action: 'bg-[#262634]', dark: false },
            { icon: 'bg-[#A78BFA]', action: 'bg-[#262634]', dark: false },
          ].map((row, idx) => (
            <div key={idx} className="flex items-center gap-2.5">
              <div className={`w-7 h-7 rounded-lg ${row.icon} shrink-0`} />
              <div className="flex-1 space-y-1">
                <div className="h-2 w-20 rounded bg-[#F4F3F8]/80" />
                <div className="h-1.5 w-12 rounded bg-[#A6A3B8]/40" />
              </div>
              <div className={`h-5 w-11 rounded-md ${row.action} flex items-center justify-center`}>
                <div
                  className={`h-1.5 w-6 rounded ${row.dark ? 'bg-[#09090D]' : 'bg-[#F4F3F8]/70'}`}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {kind === 'chat' && (
        <div className="relative w-full max-w-[232px] rounded-xl bg-[#14141E] border border-[#2C2C3E] p-3 flex flex-col gap-2 shadow-xl">
          <div className="self-start max-w-[78%] rounded-xl rounded-bl-sm bg-[#221836] border border-[#7C3AED]/30 px-2.5 py-2">
            <div className="h-1.5 w-24 rounded bg-[#F4F3F8]/75 mb-1" />
            <div className="h-1.5 w-14 rounded bg-[#A6A3B8]/50" />
          </div>
          <div className="self-end max-w-[78%] rounded-xl rounded-br-sm bg-[#FACC15] px-2.5 py-2">
            <div className="h-1.5 w-20 rounded bg-[#09090D]/80" />
          </div>
          <div className="self-start max-w-[70%] rounded-xl rounded-bl-sm bg-[#221836] border border-[#7C3AED]/30 px-2.5 py-2">
            <div className="h-1.5 w-16 rounded bg-[#F4F3F8]/75" />
          </div>
        </div>
      )}

      {kind === 'business' && (
        <div className="relative w-full max-w-[240px] rounded-xl bg-[#14141E] border border-[#2C2C3E] p-3.5 flex flex-col gap-2.5 shadow-xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div className="h-2 w-12 rounded bg-[#F4F3F8]/85" />
            <div className="flex gap-1.5">
              <div className="h-1.5 w-5 rounded bg-[#A6A3B8]/40" />
              <div className="h-1.5 w-5 rounded bg-[#A6A3B8]/40" />
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="h-3 w-36 rounded bg-[#F4F3F8]/90" />
            <div className="h-2 w-28 rounded bg-[#A78BFA]/70" />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <div className="h-6 w-16 rounded bg-[#FACC15]" />
            <div className="h-6 w-14 rounded border border-white/15" />
          </div>
        </div>
      )}

      {kind === 'football' && (
        <div className="relative w-full max-w-[238px] rounded-xl bg-[#14141E] border border-[#2C2C3E] p-3 flex flex-col gap-2 shadow-xl">
          <div className="flex items-center gap-1.5">
            <div className="h-4 w-10 rounded bg-[#FACC15]" />
            <div className="h-4 w-9 rounded bg-[#262634]" />
            <div className="h-4 w-9 rounded bg-[#262634]" />
            <div className="h-4 w-9 rounded bg-[#262634]" />
          </div>
          {[0, 1].map((row) => (
            <div
              key={row}
              className="rounded-lg bg-[#0B0B11] border border-white/5 px-2.5 py-2 flex items-center justify-between gap-2"
            >
              <div className="space-y-1.5 flex-1">
                <div className="h-2 w-20 rounded bg-[#F4F3F8]/70" />
                <div className="h-2 w-16 rounded bg-[#A6A3B8]/50" />
              </div>
              <div className="w-2 h-2 rounded-full bg-[#A78BFA]/70 shrink-0" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
