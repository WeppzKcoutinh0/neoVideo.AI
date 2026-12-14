export function Logo({ size = 36 }: { size?: number }) {
  return (
    <div className="flex items-center gap-2.5">
      <div
        className="relative grid place-items-center rounded-[28%] bg-gradient-to-br from-neon-cyan via-[#8f7bff] to-neon-violet shadow-[0_0_24px_-2px_rgba(34,228,255,.7)]"
        style={{ width: size, height: size }}
      >
        <svg viewBox="0 0 24 24" width={size * 0.5} height={size * 0.5} fill="white" aria-hidden>
          <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
        </svg>
      </div>
      <span className="text-[17px] font-semibold tracking-tight">
        neo<span className="text-gradient">Video</span>
        <span className="text-white/50">.AI</span>
      </span>
    </div>
  );
}
